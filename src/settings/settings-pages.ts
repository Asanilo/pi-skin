import { SettingsManager, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getSupportedThinkingLevels } from "@earendil-works/pi-ai/compat";
import type { TUI } from "@earendil-works/pi-tui";
import { parseColor } from "@earendil-works/pi-tui";
import { endpointName } from "../ui/gradient.ts";
import {
	prefs,
	clean,
	tr,
	title,
	savePreferences,
	portraitSources,
	logoStyles,
	paletteModes,
	type Preferences,
} from "./preferences.ts";
import { state, bumpVersion, requestRender } from "../../render/src/core/state.ts";
import { modes, saveSettings, switches } from "../../render/src/pi/settings.ts";
import { settingsLinks, type SettingsPopup } from "./settings-links.ts";
import { display, fields } from "./settings-labels.ts";
import type { FooterSegments } from "../../open-tui/extensions/open-tui/config.ts";

export type Entry = {
	name: string;
	info: string;
	action: string;
	tail?: string;
	change?(step: number): void;
};
export type Menu = {
	news?: import("../home/changelog.ts").Changelogs;
	adjustPortrait?: SettingsPopup;
	adjustNav?: SettingsPopup;
	slots: string[];
	choices: string[];
	updates: string[];
	piUpdate?: { version: string; note?: string };
	swap(index: number, name: string): void;
};
export const layouts = ["center", "below", "side"] as const;
export const sections = {
	Logo: ["", "Logo 与配色", "Logo & colors"],
	Home: ["", "首页与外观", "Home & appearance"],
	Editor: ["", "输入与状态栏", "Editor & status bar"],
	Messages: ["", "消息样式", "Message style"],
	Content: ["", "内容渲染", "Content rendering"],
	Tools: ["", "工具调用", "Tool calls"],
	General: ["", "通用", "General"],
	Advanced: ["", "高级", "Advanced"],
	Themes: ["", "主题", "Theme"],
};
export function sectionTitle(key: string) {
	const section = sections[key as keyof typeof sections];
	return section ? tr(section[1], section[2]) : title(key);
}
function row(name: string, action: string, tail = "›", change?: Entry["change"]): Entry {
	return { name, action, tail, change, info: "" };
}
const logoNames = {
	classic: ["原版合字", "Classic"],
	star: ["星点 Pi", "Star Pi"],
	outline: ["双线 Pi", "Outline Pi"],
	pi: ["圆周率 π", "Greek π"],
	prompt: ["命令行 Pi", "Prompt Pi"],
} as const;
function section(id: keyof typeof sections, tail?: string) {
	return row(sections[id][0] + "  " + sectionTitle(id), "page:" + id, tail);
}
function next<T>(choices: readonly T[], value: T, step: number) {
	return choices[(choices.indexOf(value) + step + choices.length) % choices.length];
}
type ToggleKey = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences];
function toggle(key: ToggleKey, name: string) {
	return row(name, "toggle:" + key, display(prefs[key]), () => savePreferences({ [key]: !prefs[key] }));
}

export function settingsPages(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	menu: Menu,
	tui: TUI,
	commands = pi.getCommands(),
) {
	const { tidy, editor, panels } = settingsLinks(pi);
	const installed = new Set(commands.filter((c) => c.source === "extension").map((c) => c.name));
	const has = (name: string) => installed.has(name);
	let native: SettingsManager | undefined;
	let reloadTidy = false;
	let theme = pi.getSettings?.()?.theme ?? "system";
	const themes = ctx.ui.getAllThemes?.().map((t) => t.name) ?? [];
	const more = (name: string, command: string) => row(name, "run:/" + command, panels?.[command] ? "›" : "↗");
	function tidyRows(rows: typeof fields.Messages) {
		if (!tidy) return has("tidy") ? [more("Tidy", "tidy")] : [];
		return rows.map(([id, zh, en]) =>
			row(tr(zh, en), "tidy:" + id, display(tidy.value(id)), (step) => {
				reloadTidy = tidy.change(id, step, ctx);
				tui.requestRender(true);
			}),
		);
	}
	function editorRows() {
		if (!editor) return [more("OpenTUI", "open-tui")];
		const config = editor.getConfig();
		const segment = (key: keyof FooterSegments, name: string) =>
			row(name, "segment:" + key, display(config.footerSegments[key]), () => {
				const current = editor.getConfig();
				editor.onConfigChanged({
					...current,
					footerSegments: {
						...current.footerSegments,
						[key]: !current.footerSegments[key],
					},
				});
			});
		return [
			toggle("frame", tr("输入框边框", "Editor frame")),
			toggle("band", tr("底栏彩色文字", "Footer accents")),
			row(tr("光标形状", "Cursor"), "cursor", display(config.cursorStyle), (step) =>
				editor.onConfigChanged({
					...config,
					cursorStyle: next(["block", "bar", "underline"] as const, config.cursorStyle, step),
				}),
			),
			row(tr("复制按钮", "Copy buttons"), "copy", display(config.copyButtons), () =>
				editor.onConfigChanged({ ...config, copyButtons: !config.copyButtons }),
			),
			segment("cwd", tr("当前目录", "Directory")),
			segment("gitBranch", tr("Git 分支", "Git branch")),
			segment("context", tr("上下文用量", "Context")),
			segment("liveTps", tr("生成速度", "Speed")),
			...(prefs.stats
				? [segment("tokens", tr("用量", "Tokens")), segment("cost", tr("费用", "Cost"))]
				: [toggle("stats", tr("显示用量与费用", "Enable usage and cost"))]),
		];
	}
	function rendering() {
		if (!has("better-render")) return [];
		function refresh() {
			saveSettings(ctx);
			bumpVersion();
			requestRender();
			tui.requestRender(true);
		}
		const entries = switches().map(([id, name]) =>
			row(name, "render:" + id, display(state[id]), () => {
				state[id] = !state[id];
				refresh();
			}),
		);
		entries.splice(
			3,
			0,
			row(tr("公式渲染", "Math rendering"), "render:math", display(state.math), (step) => {
				state.math = next(modes, state.math, step);
				refresh();
			}),
		);
		return entries;
	}
	// Pi exposes theme and thinking setters live. Persist other global fields
	// with its own scoped writer and signal when the running session needs /reload.
	function general() {
		const rows = [toggle("updateBadge", tr("更新角标", "Update badge"))];
		if (ctx.model) {
			const levels = getSupportedThinkingLevels(ctx.model);
			if (levels.length > 1)
				rows.push(
					row(tr("当前思考等级", "Current reasoning"), "level", pi.getThinkingLevel(), (step) => {
						if (!ctx.isIdle())
							return ctx.ui.notify(tr("请等待回答结束", "Wait for the turn to finish"), "info");
						pi.setThinkingLevel(next(levels, pi.getThinkingLevel(), step));
					}),
				);
		}
		if (ctx.cwd) {
			const manager = (native ??= SettingsManager.create(ctx.cwd, undefined, { projectTrusted: false }));
			const persist = (fn: () => void) => {
				fn();
				void manager.flush().then(() => {
					for (const { error } of manager.drainErrors()) ctx.ui.notify(String(error), "error");
				});
			};
			rows.push(
				row(tr("终端图片", "Terminal images"), "images", display(manager.getShowImages()), () =>
					persist(() => manager.setShowImages(!manager.getShowImages())),
				),
				row(tr("自动压缩", "Auto-compact"), "compact", display(manager.getCompactionEnabled()), () =>
					persist(() => manager.setCompactionEnabled(!manager.getCompactionEnabled())),
				),
			);
		}
		return rows;
	}
	function items(key: string): Entry[] {
		switch (key) {
			case "Logo": {
				const modes = {
					terminal: tr("跟随终端", "Terminal"),
					theme: tr("跟随 Pi 主题", "Pi theme"),
					custom: tr("自定义渐变", "Custom gradient"),
				};
				return [
					...logoStyles.map((style) =>
						row(
							tr(logoNames[style][0], logoNames[style][1]),
							"logo:" + style,
							prefs.logoStyle === style ? "✓" : "",
							() => savePreferences({ logoStyle: style }),
						),
					),
					row(tr("配色来源", "Color source"), "palette", modes[prefs.paletteMode], (step) =>
						savePreferences({ paletteMode: next(paletteModes, prefs.paletteMode, step) }),
					),
					...(prefs.paletteMode === "custom"
						? (["gradientStart", "gradientEnd"] as const).map((k) =>
								row(
									endpointName(k),
									"color:" + k,
									ctx.ui.theme.style("██", { fg: parseColor(prefs[k]) }) + " " + prefs[k] + " ›",
								),
							)
						: []),
					toggle("logoAnimation", tr("启动扫光", "Logo animation")),
				];
			}
			case "Home":
				return [
					section("Logo"),
					...(menu.adjustNav ? [row(tr("Logo 与菜单布局", "Logo & menu layout"), "navigation")] : []),
					row("  " + title("Shortcuts"), "page:Shortcuts"),
					toggle("showPortrait", tr("显示立绘", "Show portrait")),
					row(
						tr("立绘来源", "Portrait"),
						"portrait",
						{
							fox: tr("动态像素白狐", "Animated pixel fox"),
							characters: tr("静态字符白狐", "Still text fox"),
							custom: tr("自定义图片", "Custom picture"),
						}[prefs.portraitSource],
						(step) => savePreferences({ portraitSource: next(portraitSources, prefs.portraitSource, step) }),
					),
					...(prefs.showPortrait && prefs.portraitSource === "custom" && menu.adjustPortrait
						? [row(tr("立绘大小与位置", "Size & position"), "placement", prefs.portraitScale + "%  ›")]
						: []),
					...(prefs.portraitSource === "characters"
						? []
						: [toggle("portraitAuto", tr("立绘自动播放", "Auto-play portrait"))]),
					toggle("scenery", tr("无立绘时显示月景", "Landscape fallback")),
					toggle("showSignature", tr("显示签名", "Show signature")),
					...(themes.length ? [section("Themes", clean(theme) + " ›")] : []),
				];
			case "Themes":
				return themes.map((name) =>
					row(clean(name), "theme", theme === name ? "✓" : "", () => {
						const result = ctx.ui.setTheme(name);
						if (!result.success) throw Error(result.error);
						theme = name;
						tui.requestRender(true);
					}),
				);
			case "Editor":
				return editorRows();
			case "Messages":
				return [
					...(has("bookmarks") ? [toggle("showPins", tr("书签图钉", "Bookmark pins"))] : []),
					...tidyRows(fields.Messages),
				];
			case "Tools":
				return tidyRows(fields.Tools);
			case "Content":
				return [...rendering(), ...(tidy ? tidyRows(fields.Content) : [])];
			case "General":
				return general();
			case "Advanced":
				return [
					more(tr("Pi 原生设置", "Pi settings"), "settings"),
					row("  " + title("Extensions"), "page:Installed"),
					...(tidy ? tidyRows(fields.Advanced) : []),
					...["open-tui", "better-render", "tidy"].filter(has).map((c) => more(c, c)),
				];
			case "Shortcuts":
				return menu.slots.map((s, i) => row(i + 1 + "   " + title(s), "page:slot" + i));
		}
		if (key.startsWith("slot"))
			return menu.choices.map((s) =>
				row(title(s), "swap:" + s, s === menu.slots[Number(key.slice(4))] ? "✓" : ""),
			);
		return [
			row("  " + tr("语言", "Language"), "language", prefs.language === "zh" ? "简体中文" : "English"),
			row(
				"  " + tr("面板", "Panel"),
				"surface",
				prefs.surface === "solid" ? tr("实心", "Solid") : tr("透明", "Transparent"),
			),
			row(
				"  " + tr("布局", "Layout"),
				"layout",
				[
					"A · " + tr("居中浮窗", "Centered"),
					"B · " + tr("下方展开", "Below"),
					"C · " + tr("左右展开", "Side"),
				][layouts.indexOf(prefs.layout)],
			),
			section("Home"),
			...(has("open-tui") ? [section("Editor")] : []),
			...(has("tidy") || has("bookmarks") ? [section("Messages")] : []),
			...(has("better-render") || tidy ? [section("Content")] : []),
			...(has("tidy") ? [section("Tools")] : []),
			section("General"),
			section("Advanced"),
		];
	}
	return {
		items,
		panels,
		tidy,
		editor,
		get reload() {
			if (!native) return reloadTidy;
			const live = pi.getSettings();
			return (
				reloadTidy ||
				(live.compaction?.enabled ?? true) !== native.getCompactionEnabled() ||
				(live.terminal?.showImages ?? true) !== native.getShowImages()
			);
		},
	};
}
