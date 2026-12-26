import { getMarkdownTheme, getPackageDir, VERSION } from "@earendil-works/pi-coding-agent";
import { Markdown, matchesKey, stripTerminalSequences, visibleWidth } from "@earendil-works/pi-tui";
import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { config, updateConfig } from "../settings/config.ts";
import { clean, tr } from "../settings/preferences.ts";
import type { Panel } from "../ui/picker.ts";

type Log = { key: string; name: string; file: string; version: string };
type Extension = {
	hidden?: boolean;
	sourceInfo: { path?: string; origin: string; baseDir?: string; changelogPath?: string; source: string };
};
export type StartupNotes = {
	startupNoticesShown: boolean;
	changelogMarkdown?: string;
	extensionChangelogUpdates: { name: string; version: string; markdown: string }[];
	session?: { resourceLoader?: { getExtensions(): { extensions: Extension[] } } };
	readPackageJson?(dir: string): { name?: string; version?: string } | undefined;
};

// Pi advances its version markers before creating the header. Keep only unread
// identities in the profile, and always use the host's own package paths.
function pending(): Record<string, string> {
	const data = config("pi-skin.json").unreadChangelogs;
	return data && typeof data === "object" && !Array.isArray(data) ? { ...data } : {};
}

export class Changelogs {
	readonly pi: Log = { key: "pi", name: "Pi", file: join(getPackageDir(), "CHANGELOG.md"), version: VERSION };
	readonly packages = new Map<string, Log>();
	loaded: string[] = [];
	private unread = pending();

	has(log: Log) {
		return this.unread[log.key] === log.version;
	}
	get hasPackages() {
		return Array.from(this.packages.values()).some((item) => this.has(item));
	}
	get any() {
		return this.has(this.pi) || this.hasPackages;
	}

	// Both supported Pi versions provide the parsed notices here. Fail open
	// if a future host changes the shape or we cannot retain an unread marker.
	capture(host: StartupNotes) {
		try {
			const extensions = host.session?.resourceLoader?.getExtensions().extensions ?? [];
			this.loaded = extensions.flatMap(({ sourceInfo: info, hidden }) =>
				!hidden && info.origin === "top-level" && info.path ? [info.path] : [],
			);
			this.packages.clear();
			for (const { sourceInfo: info } of extensions) {
				if (
					info.origin !== "package" ||
					!info.changelogPath ||
					!info.baseDir ||
					this.packages.has(info.source)
				)
					continue;
				const pkg = host.readPackageJson?.(info.baseDir);
				if (!pkg?.version) continue;
				const name = clean(pkg.name || info.source);
				this.packages.set(info.source, {
					key: "package:" + name,
					name,
					file: info.changelogPath,
					version: pkg.version,
				});
			}
			if (
				host.startupNoticesShown !== false ||
				!Array.isArray(host.extensionChangelogUpdates) ||
				(!host.changelogMarkdown && !host.extensionChangelogUpdates.length)
			)
				return false;
			const next = pending();
			if (host.changelogMarkdown) next.pi = VERSION;
			for (const entry of host.extensionChangelogUpdates) {
				const log = Array.from(this.packages.values()).find(
					(p) => p.name === entry.name && p.version === entry.version,
				);
				if (!log) return false;
				next[log.key] = log.version;
			}
			updateConfig({ unreadChangelogs: next });
			this.unread = next;
			return true;
		} catch {
			return false;
		}
	}

	markRead(log: Log) {
		if (!this.has(log)) return;
		const next = pending();
		if (next[log.key] === log.version) {
			delete next[log.key];
			updateConfig({ unreadChangelogs: Object.keys(next).length ? next : undefined });
		}
		this.unread = next;
	}
}

type Entry = { major: number; minor: number; patch: number; content: string };
function entries(log: Log): (() => string)[] {
	// The host parser isn't a public export. Resolve it from the running Pi,
	// never from an extension. Keep a plain-file fallback for custom builds.
	try {
		const parser = createRequire(import.meta.url)(join(getPackageDir(), "dist/utils/changelog.js")) as {
			parseChangelog(path: string): Entry[];
			normalizeChangelogLinks(text: string, entry: Entry): string;
		};
		const parsed = parser.parseChangelog(log.file);
		if (parsed.length)
			return parsed.map(
				(e) => () => (log.key === "pi" ? parser.normalizeChangelogLinks(e.content, e) : e.content),
			);
	} catch {
		/* Some distributions only ship the bundled CLI. */
	}
	const raw = readFileSync(log.file, "utf8").trim();
	return raw
		? raw
				.split(/\n(?=##\s+\[?\d+\.\d+\.\d+)/)
				.filter((s, i, all) => i || all.length === 1 || /^## /.test(s))
				.map((text) => () => text)
		: [];
}

// One open panel keeps only the last file and a few recently visited versions.
// Pi's Markdown component reflows its cached lines on width changes.
export function noteReader() {
	let last: { log: Log; stamp: string; pages: ReturnType<typeof documentPages> } | undefined;
	return (log: Log, news: Changelogs, refresh: () => void) => {
		const { ino, size, mtimeMs, ctimeMs } = statSync(log.file);
		const stamp = [ino, size, mtimeMs, ctimeMs].join(":");
		if (last?.log !== log || last.stamp !== stamp) last = { log, stamp, pages: documentPages(log) };
		return reader(log, news, refresh, last.pages);
	};
}

function documentPages(log: Log) {
	const versions = entries(log);
	if (!versions.length) throw Error(tr("未找到更新日志", "No release notes found"));
	const pages = new Map<number, Markdown>();
	function page(i: number) {
		let view = pages.get(i);
		if (!view) {
			view = new Markdown(
				stripTerminalSequences(versions[i]()).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, ""),
				0,
				0,
				getMarkdownTheme(),
			);
			if (pages.size >= 3) pages.delete(pages.keys().next().value!);
		} else pages.delete(i);
		pages.set(i, view);
		return view;
	}
	return { page, length: versions.length };
}

function reader(log: Log, news: Changelogs, refresh: () => void, versions: ReturnType<typeof documentPages>) {
	let index = 0,
		offset = 0,
		size = 1,
		limit = 0;
	let view = versions.page(0);
	let opened = false;
	function change(step: number) {
		const next = Math.max(0, Math.min(versions.length - 1, index + step));
		if (index === next) return;
		index = next;
		offset = 0;
		view = versions.page(index);
	}
	const scroll = (step: number) => {
		offset = Math.max(0, Math.min(limit, offset + step));
	};
	return {
		scroll,
		change,
		input(key: string) {
			if (matchesKey(key, "left")) change(-1);
			if (matchesKey(key, "right")) change(1);
			if (matchesKey(key, "up")) scroll(-1);
			if (matchesKey(key, "down")) scroll(1);
			if (matchesKey(key, "pageUp")) scroll(-size);
			if (matchesKey(key, "pageDown")) scroll(size);
			if (matchesKey(key, "home")) offset = 0;
			if (matchesKey(key, "end")) offset = limit;
		},
		draw(p: Panel, height: number) {
			p.header(log.name + "  ·  " + tr("更新日志", "What's New"), true);
			const lines = view.render(p.inner);
			size = Math.max(1, height - p.y - 3);
			limit = Math.max(0, lines.length - size);
			offset = Math.min(offset, limit);
			for (let i = 0; i < size; i++) p.line(lines[offset + i] ?? "");
			p.rule();
			const number = ` ${index + 1}/${versions.length} `;
			const back = index ? p.chip("newer", " ‹ ", 0) : p.dim(" ‹ ");
			const next =
				index < versions.length - 1 ? p.chip("older", " › ", 3 + visibleWidth(number)) : p.dim(" › ");
			const percent = limit && p.inner >= 23 ? Math.round((100 * offset) / limit) + "%  " : "";
			p.line(
				back + number + next,
				p.dim(percent + (p.inner >= 37 ? tr("↑↓ 滚动  Esc 返回", "↑↓ Scroll  Esc Back") : "Esc")),
			);
			p.rule("bottom");
			if (!opened && news.has(log) && lines.length && height > 6) {
				opened = true;
				// A profile becoming read-only must never break a terminal redraw.
				try {
					news.markRead(log);
					refresh();
				} catch {
					/* Keep the dot and retry on next open. */
				}
			}
		},
	};
}
