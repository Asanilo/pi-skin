import { VERSION, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	getCapabilities,
	matchesKey,
	hyperlink,
	stripTerminalSequences,
	visibleWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import { clean, prefs, tr } from "../settings/preferences.ts";
import type { Menu } from "../settings/settings-pages.ts";
import { windowStart, type Panel } from "../ui/picker.ts";
import { supportedPi } from "../integrations/pi.ts";

import { hint, managedAction, type Report } from "./managed.ts";
import { noteReader } from "./changelog.ts";
import { checkPi, packages, packageTargets, type PackageTarget } from "./update-sources.ts";

type Scope = "official" | "extensions";
type Result = { kind: "latest" | "updated" | "failed"; detail: string };
type Progress = {
	running?: { scope: Scope; checking: boolean };
	official?: Result;
	extensions?: Result;
	checked?: boolean;
	selected?: string;
	report?: Report;
};
// Keep the running operation when its panel closes, without keeping the panel alive.
const progress = new WeakMap<Menu, Progress>();

export function updateRunning(menu: Menu) {
	return !!progress.get(menu)?.running;
}

function packageCount(menu: Menu) {
	const report = progress.get(menu)?.report;
	return menu.updates.length + Object.values(report?.items ?? {}).filter((r) => r.status === "ready").length;
}
export function updateCount(menu: Menu) {
	return prefs.updateBadge ? packageCount(menu) + Number(!!menu.piUpdate) : 0;
}

function output(text: string) {
	return stripTerminalSequences(text).split(/\r?\n/).map(clean).filter(Boolean);
}

// Both CLI commands may exit successfully after skipping an update. Only clear
// the badge on an explicit success or an up-to-date report.
async function run(pi: ExtensionAPI, target: "official" | PackageTarget, cwd: string): Promise<Result> {
	const flags = target === "official" ? ["--self"] : ["--extension", target.source];
	const response = await pi.exec("pi", ["update", ...flags], {
		cwd,
		timeout: 300000,
		maxBuffer: 1024 * 1024,
	});
	const lines = output(response.stdout);
	const errors = output(response.stderr);
	if (response.code === 0 && !response.killed && !response.truncated) {
		const ok = target === "official" ? /^Updated pi from .+ to / : /^Updated \d+ packages?:$/;
		const at = lines.findLastIndex((line) => ok.test(line));
		if (target !== "official" && at >= 0) {
			const warnings = lines.filter((line) =>
				/registry reports|Could not remove all untracked files/.test(line),
			);
			if (warnings.length) return { kind: "failed", detail: [...warnings, ...lines.slice(at)].join("\n") };
		}
		if (at >= 0) return { kind: "updated", detail: lines.slice(at).join("\n") };
		if (/^.+ is already up to date/.test(lines.at(-1) ?? "")) return { kind: "latest", detail: "" };
	}
	return {
		kind: "failed",
		detail: response.killed
			? tr("更新中断，请检查安装状态", "Interrupted. Check the installation.")
			: [...lines, ...errors].slice(-3).join("\n") || tr("未能确认更新结果", "Could not verify the update"),
	};
}

export function updateView(menu: Menu, pi: ExtensionAPI, ctx: ExtensionContext, refresh: () => void) {
	const state = progress.get(menu) ?? {};
	progress.set(menu, state);
	const news = menu.news;
	const openNotes = noteReader();
	let reading: ReturnType<typeof openNotes> | undefined;
	const preferOfficial = (news?.has(news.pi) || menu.piUpdate) && !packageCount(menu) && !news?.hasPackages;
	let scope: Scope = state.running?.scope ?? (preferOfficial ? "official" : "extensions");
	let offset = 0;
	let list: PackageTarget[] | undefined;
	const offline = /^(1|yes|true)$/i.test(process.env.PI_OFFLINE ?? "");
	const withLogs = (items: PackageTarget[]) => {
		// Loaded local packages may have a changelog too. They remain read-only.
		for (const [source, log] of news?.packages ?? []) {
			if (!items.some((item) => item.source === source || item.aliases?.includes(source)))
				items.push({ source, name: log.name, version: log.version, pinned: true, kind: "Local" });
		}
		return items;
	};
	const notes = (item?: PackageTarget) =>
		item ? [item.source, ...(item.aliases ?? [])].map((s) => news?.packages.get(s)).find(Boolean) : undefined;
	const detail = (item?: PackageTarget) =>
		item?.managed ? state.report?.items[item.managed.path] : undefined;
	const pendingUpdate = (item: PackageTarget) =>
		item.managed ? detail(item)?.status === "ready" : !item.pinned && menu.updates.includes(item.name);
	const unread = (item: PackageTarget) => {
		const log = notes(item);
		return log && news?.has(log);
	};
	const available = () => {
		if (!list) {
			try {
				list = withLogs(packageTargets(packages(ctx).listConfiguredPackages(), news?.loaded));
			} catch (error) {
				list = withLogs([]);
				state.extensions = { kind: "failed", detail: clean(String(error)) };
			}
			if (!list.some((p) => p.source === state.selected))
				state.selected = (list.find(unread) ?? list.find(pendingUpdate) ?? list[0])?.source;
		}
		return list;
	};
	const target = () => available().find((p) => p.source === state.selected);
	const selectedLog = () => (scope === "official" ? news?.pi : notes(target()));
	const enabled = () =>
		!offline && !state.running && !(scope === "official" && state.official?.kind === "updated");
	function installable() {
		if (!enabled()) return false;
		if (scope === "official") return !!menu.piUpdate;
		const pkg = target();
		return !!pkg && pendingUpdate(pkg);
	}

	async function perform(checking: boolean) {
		if (checking ? !enabled() : !installable()) return;
		const tab = scope;
		const item = tab === "extensions" ? target() : "official";
		offset = 0;
		state.running = { scope: tab, checking };
		delete state[tab];
		try {
			if (checking) {
				if (tab === "official") {
					menu.piUpdate = await checkPi();
					if (!menu.piUpdate) state.official = { kind: "latest", detail: "" };
				} else {
					const manager = packages(ctx);
					delete state.report;
					const [native, managed] = await Promise.allSettled([
						manager.checkForAvailableUpdates(),
						available().some((p) => p.managed) ? managedAction(pi) : undefined,
					]);
					if (managed.status === "fulfilled") state.report = managed.value;
					const pending = native.status === "fulfilled" ? native.value : [];
					list = withLogs(packageTargets(manager.listConfiguredPackages(), news?.loaded));
					for (const entry of pending) {
						const pkg = list.find((p) => p.source === entry.source);
						if (pkg) pkg.name = clean(entry.displayName);
					}
					menu.updates.splice(0, menu.updates.length, ...new Set(pending.map((p) => clean(p.displayName))));
					state.selected = (
						list.find(pendingUpdate) ??
						list.find((p) => hint(detail(p)?.status)) ??
						list.find(unread) ??
						list[0]
					)?.source;
					state.checked = true;
					if (native.status === "rejected" || managed.status === "rejected")
						state.extensions = {
							kind: "failed",
							detail:
								native.status === "rejected"
									? tr("Pi 包检查失败", "Pi package check failed")
									: tr("总仓检查失败", "Collection check failed"),
						};
				}
			} else if (item) {
				let result: Result;
				if (item !== "official" && item.managed) {
					await managedAction(pi, item, state.report);
					delete state.report!.items[item.managed.path];
					result = { kind: "updated", detail: "restart" };
				} else result = await run(pi, item, ctx.cwd);
				state[tab] = result;
				if (result.kind !== "failed") {
					if (item !== "official") {
						const index = item.managed ? -1 : menu.updates.indexOf(item.name);
						if (index >= 0) menu.updates.splice(index, 1);
						list = undefined;
					} else delete menu.piUpdate;
				}
			}
		} catch (error) {
			state[tab] = { kind: "failed", detail: clean(String(error)) };
		} finally {
			delete state.running;
			refresh();
		}
	}

	function pick(index: number) {
		if (scope !== "extensions" || state.running) return;
		const item = available()[index];
		if (item) {
			state.selected = item.source;
			delete state.extensions;
		}
	}
	return {
		get reading() {
			return !!reading;
		},
		showNotes() {
			const log = selectedLog();
			if (news && log) reading = openNotes(log, news, refresh);
		},
		readerAction(action: string) {
			if (action === "back") reading = undefined;
			else if (action === "older") reading?.change(1);
			else if (action === "newer") reading?.change(-1);
		},
		readerInput(key: string) {
			if (matchesKey(key, "escape")) reading = undefined;
			else reading?.input(key);
		},
		select(next: string) {
			if (next === "official" || next === "extensions") {
				scope = next;
				offset = 0;
			}
		},
		pick,
		scroll(delta: number) {
			if (reading) return reading.scroll(delta);
			if (scope === "official") offset = Math.max(0, offset + delta);
			else {
				const items = available();
				pick(
					Math.max(
						0,
						Math.min(items.length - 1, items.findIndex((p) => p.source === state.selected) + delta),
					),
				);
			}
		},
		check: () => perform(true),
		install: () => perform(false),
		draw(p: Panel, height: number) {
			if (reading) return reading.draw(p, height);
			const official = scope === "official";
			const compact = p.inner < 54;
			const result = state[scope];
			const release = menu.piUpdate;
			const count = packageCount(menu);
			p.rule(p.y ? "mid" : "top");
			let head = "";
			for (const [id, label, n, hasNotes] of [
				["update:official", tr("官方", "Official"), Number(!!release), news?.has(news.pi)],
				["update:extensions", tr("扩展", "Packages"), count, news?.hasPackages],
				["page:Installed", tr("命令 ›", "Commands ›"), 0, false],
			] as const) {
				if (head) head += p.dim(compact ? "  " : "   │   ");
				const name =
					p.inner < 44
						? id === "page:Installed"
							? ""
							: id === "update:official"
								? "Pi"
								: tr("扩展", "Pkgs")
						: label;
				head += p.chip(
					id,
					name + (hasNotes ? " ●" : "") + (n && p.inner >= 28 ? " ↑" + n : ""),
					visibleWidth(head),
					id === "update:" + scope,
				);
			}
			p.line(head, p.chip("close", "  ", p.inner - 3));
			p.rule();
			let status = offline
				? tr("离线模式", "Offline mode")
				: state.running
					? state.running.checking
						? tr("检查中…", "Checking…")
						: tr("更新中…", "Updating…")
					: result?.kind === "failed"
						? result.detail
						: result?.kind === "updated"
							? official || result.detail === "restart"
								? tr("已更新，重启 Pi 生效", "Updated · Restart Pi")
								: tr("已更新，输入 /reload 生效", "Updated · Run /reload")
							: result?.kind === "latest"
								? tr("已是最新版本", "Up to date")
								: official
									? release && !supportedPi.split(" || ").includes(release.version)
										? tr("此版本尚未通过皮肤兼容测试", "Skin compatibility untested")
										: tr("共用此安装的所有实例", "Shared Pi installation")
									: count
										? tr(
												`${count} 个可用更新`,
												count === 1 ? "1 update available" : `${count} updates available`,
											)
										: state.checked
											? tr("未发现更新", "No updates reported")
											: tr("选择扩展，单独更新", "Select a package to update");
			const size = Math.min(
				official ? 5 : Math.max(4, Math.min(8, available().length)),
				Math.max(1, height - p.y - 4),
			);
			if (official) {
				const url = "https://pi.dev/changelog";
				const lines = [
					p.hot("Pi " + VERSION) + (release ? "  →  " + p.theme.fg("success", release.version) : ""),
					p.dim(getCapabilities().hyperlinks ? hyperlink(url, url) : url),
					...wrapTextWithAnsi(clean(release?.note ?? result?.detail ?? ""), p.inner),
				];
				offset = Math.min(offset, Math.max(0, lines.length - size));
				for (let i = 0; i < size; i++) p.line(lines[offset + i]);
			} else {
				const entries = available();
				const selected = entries.findIndex((p) => p.source === state.selected);
				const start = windowStart(selected, entries.length, size);
				const item = entries[selected];
				const info = detail(item);
				if (!offline && !state.running && !result) {
					const warning = hint(info?.status);
					const partial = Object.values(state.report?.items ?? {}).some(
						(r) => r.status === "error" || r.status === "conflict",
					);
					if (warning) status = warning;
					else if (info?.status === "ready")
						status = tr("总仓已验证", "Reviewed release") + " → " + clean(info.version ?? "");
					else if (item?.name === "Pi Skin") status = "Pi Skin · OpenTUI · Tidy";
					else if (item?.kind === "Local" && !item.managed)
						status = tr("仅本地 · 手动维护", "Local only · manual updates");
					else if (partial) status = tr("部分检查失败", "Some checks failed");
				}
				for (let i = start; i < start + size; i++) {
					const item = entries[i];
					if (item)
						p.row(
							"package:" + i,
							item.name + (unread(item) ? " ●" : ""),
							i === selected,
							[
								!compact || p.inner >= 42 ? item.version : "",
								item.kind === "Patched"
									? tr("补丁", "Patched")
									: item.kind === "Local"
										? tr("本地", "Local")
										: item.kind,
								pendingUpdate(item)
									? "↑"
									: hint(detail(item)?.status)
										? "!"
										: item.pinned && !item.managed && item.kind !== "Local"
											? tr("固定", "Pinned")
											: "",
							]
								.filter(Boolean)
								.join("  "),
						);
					else p.line(i === 0 ? p.dim(tr("没有扩展", "No extensions")) : "");
				}
			}
			const position = official
				? ""
				: available().findIndex((p) => p.source === state.selected) + 1 + "/" + available().length;
			p.line(result?.kind === "failed" ? p.theme.fg("error", status) : p.dim(status), p.dim(position));
			p.rule();
			const check = tr("检查", "Check") + (compact ? "" : " ↵");
			const update = tr("更新", "Update") + (compact ? "" : " U");
			const action = (id: string, label: string, x: number, on: boolean) =>
				on ? p.chip(id, label, x, true) : p.dim(label);
			const x = p.inner - visibleWidth(check + update) - 3;
			const log = selectedLog();
			const dot = log && news?.has(log) ? "● " : "";
			const label =
				dot + (x < 16 ? tr("日志", "Log") : tr("更新日志", "What's New")) + (compact ? "" : "  L");
			p.line(
				log ? p.chip("notes", label, 0, !!news?.has(log)) : p.dim(compact ? "← →" : "← →   ↑ ↓   Esc"),
				action("check", check, x, enabled()) +
					p.dim(" │ ") +
					action("install", update, p.inner - visibleWidth(update), installable()),
			);
			p.rule("bottom");
		},
	};
}
