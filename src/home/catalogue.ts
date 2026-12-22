import { basename, dirname } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { clean, prefs, tr } from "../settings/preferences.ts";
import type { Menu, Entry } from "../settings/settings-pages.ts";
type Command = ReturnType<ExtensionAPI["getCommands"]>[number];
function friendly(c: Command) {
	if (c.name === "tidy") return "Tidy";
	if (c.name === "open-tui") return "OpenTUI";
	const { source, path } = c.sourceInfo;
	if (source === "builtin") return "Pi";
	const name = /^(auto|local|cli|\.\.?\/|\/)/.test(source)
		? /^(index|main)\.ts$/.test(basename(path))
			? basename(dirname(path))
			: basename(path, ".ts")
		: source.replace(/^npm:/, "").replace(/@\d.*$/, "");
	return (
		(
			{ "open-tui": "OpenTUI", "pi-open-tui": "OpenTUI", "pi-skin": "Pi Skin", "pi-tidy": "Tidy" } as Record<
				string,
				string
			>
		)[name] ??
		(clean(name) || c.name)
	);
}
export function updateCount(menu: Menu) {
	return prefs.updateBadge ? menu.updates.length + Number(!!menu.piUpdate) : 0;
}

export function catalogue(key: string, commands: Command[], menu: Menu): Entry[] {
	if (key === "Extensions") {
		const groups = new Map<string, Command[]>();
		for (const c of commands.filter((c) => c.source === "extension")) {
			const name = friendly(c);
			if (!groups.has(name)) groups.set(name, []);
			groups.get(name)!.push(c);
		}
		const entries: Entry[] = [];
		if (menu.piUpdate) {
			const { version, note } = menu.piUpdate;
			entries.push({
				name: "↑ Pi " + clean(version),
				info: ["pi update", "https://pi.dev/changelog", clean(note ?? "")].filter(Boolean).join("\n"),
				action: "updates",
			});
		}
		if (menu.updates.length)
			entries.push({
				name: "↑ " + tr("扩展更新", "Packages"),
				info: menu.updates.join(" · ") + "  —  pi update --extensions",
				action: "updates",
				tail: String(menu.updates.length),
			});
		for (const [name, cmds] of groups) {
			const panel = cmds.find((c) => ["open-tui", "tidy", "skin-settings", "better-render"].includes(c.name));
			entries.push({
				name,
				tail: panel ? "" : "›",
				info:
					tr("● 已加载", "● Loaded") +
					"  " +
					(panel ? tr("包含设置面板", "Settings available") : "") +
					"  " +
					cmds.map((c) => "/" + c.name).join("  "),
				action: "group:" + name,
			});
		}
		return entries;
	}
	const destinations = new Map([
		["open-tui", "Editor"],
		["better-render", "Content"],
		["tidy", "Messages"],
	]);
	const kind = key === "Skills" ? "skill" : key === "Prompts" ? "prompt" : "extension";
	return commands
		.filter((c) => c.source === kind && (!key.startsWith("group:") || friendly(c) === key.slice(6)))
		.map((c) => ({
			name: c.name.replace(/^skill:/, ""),
			info: clean(c.description ?? "") || "/" + c.name,
			action:
				key.startsWith("group:") && destinations.has(c.name)
					? "page:" + destinations.get(c.name)
					: "insert:/" + c.name,
		}));
}
