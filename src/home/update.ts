import { VERSION, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	getCapabilities,
	hyperlink,
	stripTerminalSequences,
	visibleWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import { clean, prefs, tr } from "../settings/preferences.ts";
import type { Menu } from "../settings/settings-pages.ts";
import type { Panel } from "../ui/picker.ts";
import { supportedPi } from "../integrations/pi.ts";

type Scope = "official" | "extensions";
type Result = { kind: "latest" | "updated" | "failed"; detail: string };
type Progress = { running?: Scope; official?: Result; extensions?: Result };
// Keep the running operation when its panel closes, without keeping the panel alive.
const progress = new WeakMap<Menu, Progress>();

export function updateCount(menu: Menu) {
	return prefs.updateBadge ? menu.updates.length + Number(!!menu.piUpdate) : 0;
}

function output(text: string) {
	return stripTerminalSequences(text).split(/\r?\n/).map(clean).filter(Boolean);
}

// Both CLI commands may exit successfully after skipping an update. Only clear
// the badge on an explicit success or an up-to-date report.
async function run(pi: ExtensionAPI, scope: Scope, cwd: string): Promise<Result> {
	const flag = scope === "official" ? "--self" : "--extensions";
	const response = await pi.exec("pi", ["update", flag], { cwd, timeout: 300000, maxBuffer: 1024 * 1024 });
	const lines = output(response.stdout);
	const errors = output(response.stderr);
	if (response.code === 0 && !response.killed && !response.truncated) {
		const ok = scope === "official" ? /^Updated pi from .+ to / : /^Updated \d+ packages?:$/;
		const at = lines.findLastIndex((line) => ok.test(line));
		if (scope === "extensions" && at >= 0) {
			const warnings = lines.filter((line) =>
				/registry reports|Could not remove all untracked files/.test(line),
			);
			if (warnings.length) return { kind: "failed", detail: [...warnings, ...lines.slice(at)].join("\n") };
		}
		if (at >= 0) return { kind: "updated", detail: lines.slice(at).join("\n") };
		if (/^(pi is|Packages are) already up to date/.test(lines.at(-1) ?? ""))
			return { kind: "latest", detail: "" };
	}
	return {
		kind: "failed",
		detail: response.killed
			? tr("更新中断，请检查安装状态", "Interrupted. Check the installation.")
			: [...lines, ...errors].slice(-3).join("\n") || tr("未能确认更新结果", "Could not verify the update"),
	};
}

export function updateView(menu: Menu, pi: ExtensionAPI, cwd: string, refresh: () => void) {
	const state = progress.get(menu) ?? {};
	progress.set(menu, state);
	let scope: Scope = state.running ?? (!menu.piUpdate && menu.updates.length ? "extensions" : "official");
	let offset = 0;
	const offline = /^(1|yes|true)$/i.test(process.env.PI_OFFLINE ?? "");
	const enabled = () => !offline && !state.running && state[scope]?.kind !== "updated";
	async function start() {
		if (!enabled()) return;
		const target = scope;
		offset = 0;
		state.running = target;
		delete state[target];
		try {
			const result = await run(pi, target, cwd);
			state[target] = result;
			if (result.kind !== "failed") {
				if (target === "official") delete menu.piUpdate;
				else menu.updates.length = 0;
			}
		} catch (error) {
			state[target] = { kind: "failed", detail: clean(String(error)) };
		} finally {
			delete state.running;
			refresh();
		}
	}
	return {
		select(next: string) {
			if (next === "official" || next === "extensions") {
				scope = next;
				offset = 0;
			}
		},
		scroll(delta: number) {
			offset = Math.max(0, offset + delta);
		},
		start,
		draw(p: Panel, height: number) {
			const official = scope === "official";
			const result = state[scope];
			const busy = state.running === scope;
			const release = menu.piUpdate;
			const count = menu.updates.length;
			const compact = p.inner < 39;
			const gap = compact ? " │ " : "   │   ";
			const tab = (id: Scope, label: string, n: number, x: number) => {
				const text = label + (n && p.inner >= 30 ? " ↑" + n : "");
				return p.chip("update:" + id, text, x, scope === id);
			};
			p.rule(p.y ? "mid" : "top");
			const first = tab("official", (compact ? "" : "π  ") + tr("官方", "Official"), Number(!!release), 0);
			const second = tab(
				"extensions",
				(compact ? "" : "  ") + tr("扩展", "Extensions"),
				count,
				visibleWidth(first) + visibleWidth(gap),
			);
			p.line(first + p.dim(gap) + second, p.chip("close", "  ", p.inner - 3));
			p.rule();

			const rows: string[] = [];
			const add = (s: string) => rows.push(...wrapTextWithAnsi(s, p.inner));
			if (official) {
				add(
					p.hot("Pi " + VERSION) + (release ? "  →  " + p.theme.fg("success", clean(release.version)) : ""),
				);
				add(
					p.dim(tr("共用此安装的 Pi 实例都会升级", "Applies to all profiles sharing this Pi installation")),
				);
				if (release && !supportedPi.split(" || ").includes(release.version))
					add(
						p.theme.fg(
							"warning",
							tr("此版本尚未通过皮肤兼容测试", "Skin compatibility untested for this version"),
						),
					);
			} else {
				add(p.hot(tr("npm 和 Git 扩展", "npm & Git extensions")));
				add(p.dim(tr("本地 Pi Skin 套件保持不变", "Local Pi Skin packages stay unchanged")));
			}
			if (offline) add(p.dim(tr("离线模式", "Offline mode")));
			else if (busy) add(p.hot(tr("正在更新…", "Updating…")));
			else if (state.running) add(p.dim(tr("另一项正在更新…", "Other update in progress…")));
			else if (result) {
				const status =
					result.kind === "latest"
						? tr("已是最新版本", "Up to date")
						: result.kind === "failed"
							? tr("更新未完成", "Update incomplete")
							: official
								? tr("已更新，重启 Pi 生效", "Updated · Restart Pi")
								: tr("已更新，输入 /reload 生效", "Updated · Run /reload");
				add(p.theme.fg(result.kind === "failed" ? "error" : "success", status));
				if (result.detail) add(result.detail);
			} else if (official ? !release : !count) add(p.dim(tr("暂无更新通知", "No update notice")));
			if (official) {
				const url = "https://pi.dev/changelog";
				add(p.dim(getCapabilities().hyperlinks ? hyperlink(url, url) : url));
				if (release?.note) add(clean(release.note));
			} else for (const name of menu.updates) add("↑  " + clean(name));

			const size = Math.min(Math.max(5, rows.length), 8, Math.max(1, height - p.y - 4));
			offset = Math.min(offset, Math.max(0, rows.length - size));
			for (let i = 0; i < size; i++) p.line(rows[offset + i]);
			const command = official ? "pi update --self" : "pi update --extensions";
			p.line(p.dim(command), rows.length > size ? p.dim(`${offset + 1}/${rows.length - size + 1} ↑↓`) : "");
			const button =
				result?.kind === "failed"
					? tr(" 重试 ↵ ", " Retry ↵ ")
					: (official ? !!release : !!count)
						? tr(" 立即更新 ↵ ", " Update now ↵ ")
						: tr(" 检查并更新 ↵ ", " Check & update ↵ ");
			p.finish(
				compact ? "← →   Esc" : tr("← → 切换   Esc 关闭", "← → Switch   Esc Close"),
				enabled() ? button : undefined,
			);
		},
	};
}
