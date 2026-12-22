import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { readConfig, updateConfig } from "./config.ts";
export const portraitSources = ["fox", "characters", "custom"] as const;
export const logoStyles = ["classic", "star", "outline", "pi", "prompt"] as const;
export const paletteModes = ["terminal", "theme", "custom"] as const;
export const validHex = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-f]{6}$/i.test(s);
export const placementDefaults = { portraitScale: 150, portraitX: 0, portraitY: 0 };
export type Placement = typeof placementDefaults;
export function placement(data: Partial<Placement>): Placement {
	function value(name: keyof Placement, min: number, max: number) {
		const n = data[name];
		return typeof n === "number" && Number.isFinite(n)
			? Math.min(max, Math.max(min, Math.round(n)))
			: placementDefaults[name];
	}
	return {
		portraitScale: value("portraitScale", 50, 250),
		portraitX: value("portraitX", -40, 40),
		portraitY: value("portraitY", -16, 16),
	};
}
// Offsets are relative to the automatic layout. Gaps count empty rows
// before the four shortcuts and Exit, including the gap below the logo.
export type HomeNav = { logoX: number; menuX: number; logoY: number; gaps: number[] };
export function homeNav(data?: Partial<HomeNav>): HomeNav {
	const int = (v: unknown, min: number, max: number, fallback = 0) =>
		typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback;
	return {
		logoX: int(data?.logoX, -240, 240),
		menuX: int(data?.menuX, -240, 240),
		logoY: int(data?.logoY, -80, 80),
		gaps: [2, 1, 1, 1, 1].map((n, i) => int(data?.gaps?.[i], 0, i ? 8 : 16, n)),
	};
}
export type Preferences = Placement & {
	homeNav: HomeNav;
	logoStyle: (typeof logoStyles)[number];
	paletteMode: (typeof paletteModes)[number];
	gradientStart: string;
	gradientEnd: string;
	color: "accent" | "warning" | "success";
	language: "zh" | "en";
	layout: "center" | "below" | "side";
	surface: "solid" | "transparent";
	band: boolean;
	frame: boolean;
	stats: boolean;
	scenery: boolean;
	logoAnimation: boolean;
	showPortrait: boolean;
	portraitSource: (typeof portraitSources)[number];
	portraitAuto: boolean;
	showSignature: boolean;
	showPins: boolean;
	updateBadge: boolean;
};
// Pi loads the two extensions separately. Share only the per-agent display preferences.
const id = Symbol.for("pi-skin.preferences.v1:" + getAgentDir());
const host = globalThis as typeof globalThis & { [id]: Preferences };
const overlayId = Symbol.for("pi-skin.panels:" + getAgentDir());
export const overlays = ((globalThis as typeof globalThis & { [overlayId]: Set<object> })[overlayId] ??=
	new Set<object>());
export function loadPreferences(): Preferences {
	let data;
	try {
		data = readConfig();
	} catch {
		data = {};
	}
	return {
		...placement(data),
		homeNav: homeNav(data.homeNav),
		logoStyle: logoStyles.includes(data.logoStyle) ? data.logoStyle : "classic",
		paletteMode: paletteModes.includes(data.paletteMode) ? data.paletteMode : "terminal",
		gradientStart: validHex(data.gradientStart) ? data.gradientStart : "#9384DB",
		gradientEnd: validHex(data.gradientEnd) ? data.gradientEnd : "#98E4D0",
		color: data.color === "warning" || data.color === "success" ? data.color : "accent",
		language: data.language === "en" ? "en" : "zh",
		layout: ["center", "below", "side"].includes(data.layout) ? data.layout : "below",
		surface: data.surface === "transparent" ? "transparent" : "solid",
		band: data.band !== false,
		frame: data.frame !== false,
		stats: data.stats !== false,
		scenery: data.scenery !== false,
		logoAnimation: data.logoAnimation !== false,
		showPortrait: data.showPortrait !== false,
		portraitSource: portraitSources.includes(data.portraitSource) ? data.portraitSource : "custom",
		portraitAuto: data.portraitAuto !== false,
		showSignature: data.showSignature !== false,
		showPins: data.showPins !== false,
		updateBadge: data.updateBadge !== false,
	};
}
export const prefs = (host[id] ??= loadPreferences());
export function savePreferences(patch: Partial<Preferences> & { homeSlots?: string[] }) {
	updateConfig(patch);
	const { homeSlots, ...display } = patch;
	Object.assign(prefs, display);
}
export const tr = (zh: string, en: string) => (prefs.language === "zh" ? zh : en);
const titles: Record<string, string> = {
	Resume: "恢复会话",
	Skills: "技能",
	Exit: "退出",
	Installed: "扩展命令",
	Extensions: "扩展",
	Settings: "设置",
	Appearance: "外观",
	Commands: "命令",
	Prompts: "提示词",
	Models: "模型",
	Shortcuts: "快捷入口",
};
export const title = (key: string) => tr(titles[key] ?? key, key);
export const clean = (text: string) => text.replace(/[\x00-\x1f\x7f-\x9f]/g, " ").trim();
