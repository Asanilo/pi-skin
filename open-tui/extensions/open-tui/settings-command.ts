import { provideSettings } from "../../../src/settings/settings-links.ts";
import { prefs, savePreferences, tr } from "../../../src/settings/preferences.ts";
import { compactSettings } from "../../../src/ui/compact-settings.ts";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { CursorStyle, IconMode, OpenTuiConfig, SettingsLanguage, ThinkingPeekLines } from "./config.ts";

interface SettingItem {
	id: string;
	label: string;
	currentValue: string;
}

interface SettingGroup {
	label?: string;
	items: SettingItem[];
}

type Tab = "features" | "icons" | "segments" | "telemetry";

const TABS: Tab[] = ["features", "icons", "segments", "telemetry"];

const COPY = {
	en: {
		tabs: { features: "General", icons: "Appearance", segments: "Footer", telemetry: "Telemetry" },
		sections: {
			extension: "Extension",
			interface: "Interface",
			messages: "Messages & tools",
			footer: "Footer",
			icons: "Icons",
			editor: "Editor",
			location: "Location",
			git: "Git",
			runtime: "Runtime",
			usage: "Usage",
			other: "Other",
			measurements: "Measurements",
		},
		labels: {
			enabled: "Enabled",
			header: "Override header",
			inlineFooter: "Footer in editor border",
			copyButtons: "Copy buttons",
			thinkingPeek: "Thinking peek",
			toolView: "Tool view",
			extensionTools: "Compact extension tools",
			language: "Language",
			cursorStyle: "Cursor style",
			iconMode: "Icon mode",
			cwd: "CWD",
			hostname: "Hostname",
			sessionName: "Session name",
			gitBranch: "Git branch",
			gitStatus: "Git status",
			gitCommit: "Git tag (detached HEAD)",
			runtime: "Project runtime",
			context: "Context usage",
			contextBar: "Context bar",
			tokens: "Session tokens",
			cost: "Session cost",
			extensionStatuses: "Extension status line",
			extensionSegments: "Extension footer segments",
			capitalizeProviderName: "Capitalize provider name",
			nerdIconSpacing: "Extra space after Nerd icons",
			liveTps: "Live TPS",
			totalDuration: "Total duration",
			tokenCounts: "Run tokens",
			stallDetails: "Stall details",
			costRate: "Price per 1M tokens",
		},
		values: {
			on: "On",
			off: "Off",
			thinkingPeek: { off: "Off", one: "1 line", two: "2 lines" },
			toolView: { native: "Native", compact: "Compact" },
			languages: { en: "English", zh: "简体中文" },
			cursorStyles: { block: "Block", bar: "Bar", underline: "Underline" },
			icons: { auto: "Auto", nerd: "Nerd", unicode: "Unicode", ascii: "ASCII" },
		},
	},
	zh: {
		tabs: { features: "常规", icons: "外观", segments: "底栏", telemetry: "遥测" },
		sections: {
			extension: "扩展",
			interface: "界面",
			messages: "消息与工具",
			footer: "底栏",
			icons: "图标",
			editor: "输入框",
			location: "位置",
			git: "Git",
			runtime: "运行环境",
			usage: "用量",
			other: "其他",
			measurements: "测量指标",
		},
		labels: {
			enabled: "启用",
			header: "覆盖顶部信息栏",
			inlineFooter: "底栏嵌入输入框",
			copyButtons: "复制按钮",
			thinkingPeek: "思考预览",
			toolView: "工具视图",
			extensionTools: "紧凑显示扩展工具",
			language: "语言",
			cursorStyle: "光标样式",
			iconMode: "图标模式",
			cwd: "当前目录",
			hostname: "主机名",
			sessionName: "会话名",
			gitBranch: "Git 分支",
			gitStatus: "Git 状态",
			gitCommit: "Git 标签（分离 HEAD）",
			runtime: "项目运行环境",
			context: "上下文用量",
			contextBar: "上下文进度条",
			tokens: "会话 Token",
			cost: "会话费用",
			extensionStatuses: "扩展状态行",
			extensionSegments: "扩展底栏片段",
			capitalizeProviderName: "提供商名称首字母大写",
			nerdIconSpacing: "Nerd 图标后额外留空",
			liveTps: "实时 TPS",
			totalDuration: "总耗时",
			tokenCounts: "单次运行 Token",
			stallDetails: "停顿详情",
			costRate: "每百万 Token 单价",
		},
		values: {
			on: "开",
			off: "关",
			thinkingPeek: { off: "关", one: "单行", two: "双行" },
			toolView: { native: "原生", compact: "紧凑" },
			languages: { en: "English", zh: "简体中文" },
			cursorStyles: { block: "块", bar: "竖线", underline: "下划线" },
			icons: { auto: "自动", nerd: "Nerd", unicode: "Unicode", ascii: "ASCII" },
		},
	},
} as const;

type SettingsCopy = (typeof COPY)[SettingsLanguage];

function formatThinkingPeekLines(lines: ThinkingPeekLines, copy: SettingsCopy): string {
	const values = [copy.values.thinkingPeek.off, copy.values.thinkingPeek.one, copy.values.thinkingPeek.two];
	return values[lines] ?? values[0];
}

function toggleSetting(config: OpenTuiConfig, key: keyof OpenTuiConfig["footerSegments"]): OpenTuiConfig {
	return {
		...config,
		footerSegments: {
			...config.footerSegments,
			[key]: !config.footerSegments[key],
		},
	};
}

function cycleIconMode(config: OpenTuiConfig): OpenTuiConfig {
	const order: IconMode[] = ["auto", "nerd", "unicode", "ascii"];
	const currentIdx = order.indexOf(config.icons.mode);
	const next = order[(currentIdx + 1) % order.length]!;
	return { ...config, icons: { mode: next } };
}

function toggleEnabled(config: OpenTuiConfig): OpenTuiConfig {
	return { ...config, enabled: !config.enabled };
}

function toggleLanguage(config: OpenTuiConfig): OpenTuiConfig {
	return { ...config, settingsLanguage: config.settingsLanguage === "en" ? "zh" : "en" };
}

function cycleCursorStyle(config: OpenTuiConfig): OpenTuiConfig {
	const order: CursorStyle[] = ["block", "bar", "underline"];
	const currentIdx = order.indexOf(config.cursorStyle);
	const next = order[(currentIdx + 1) % order.length]!;
	return { ...config, cursorStyle: next };
}

function toggleTelemetry(config: OpenTuiConfig, key: keyof OpenTuiConfig["telemetry"]): OpenTuiConfig {
	return {
		...config,
		telemetry: { ...config.telemetry, [key]: !config.telemetry[key] },
	};
}

function cycleThinkingPeek(config: OpenTuiConfig): OpenTuiConfig {
	const next = ([1, 2, 0] as const)[config.thinkingPeek.lines] ?? 0;
	return {
		...config,
		thinkingPeek: { lines: next },
	};
}

function buildFeaturesItems(config: OpenTuiConfig, copy: SettingsCopy): SettingGroup[] {
	const flag = (value: boolean) => value ? copy.values.on : copy.values.off;
	return [
		{
			label: copy.sections.extension,
			items: [{ id: "enabled", label: copy.labels.enabled, currentValue: flag(config.enabled) }],
		},
		{
			label: copy.sections.interface,
			items: [
				{ id: "header", label: copy.labels.header, currentValue: flag(config.header) },
				{ id: "settingsLanguage", label: copy.labels.language, currentValue: copy.values.languages[config.settingsLanguage] },
			],
		},
		{
			label: copy.sections.messages,
			items: [
				{ id: "thinkingPeek", label: copy.labels.thinkingPeek, currentValue: formatThinkingPeekLines(config.thinkingPeek.lines, copy) },
				{ id: "copyButtons", label: copy.labels.copyButtons, currentValue: flag(config.copyButtons) },
				{ id: "toolView", label: copy.labels.toolView, currentValue: copy.values.toolView[config.toolView.mode] },
				...(config.toolView.mode === "compact" ? [
					{ id: "extensionTools", label: `  ${copy.labels.extensionTools}`, currentValue: flag(config.toolView.extensionTools) },
				] : []),
			],
		},
		{
			label: copy.sections.footer,
			items: [{ id: "inlineFooter", label: copy.labels.inlineFooter, currentValue: flag(config.inlineFooter) }],
		},
	];
}

function buildIconsItems(config: OpenTuiConfig, copy: SettingsCopy): SettingGroup[] {
	return [
		{
			label: copy.sections.icons,
			items: [{ id: "mode", label: copy.labels.iconMode, currentValue: copy.values.icons[config.icons.mode] }],
		},
		{
			label: copy.sections.editor,
			items: [{ id: "cursorStyle", label: copy.labels.cursorStyle, currentValue: copy.values.cursorStyles[config.cursorStyle] }],
		},
	];
}

function buildSegmentsItems(config: OpenTuiConfig, copy: SettingsCopy): SettingGroup[] {
	const segs = config.footerSegments;
	const flag = (value: boolean) => value ? copy.values.on : copy.values.off;
	return [
		{
			label: copy.sections.location,
			items: [
				{ id: "cwd", label: copy.labels.cwd, currentValue: flag(segs.cwd) },
				{ id: "hostname", label: copy.labels.hostname, currentValue: flag(segs.hostname) },
				{ id: "sessionName", label: copy.labels.sessionName, currentValue: flag(segs.sessionName) },
			],
		},
		{
			label: copy.sections.git,
			items: [
				{ id: "gitBranch", label: copy.labels.gitBranch, currentValue: flag(segs.gitBranch) },
				{ id: "gitStatus", label: copy.labels.gitStatus, currentValue: flag(segs.gitStatus) },
				{ id: "gitCommit", label: copy.labels.gitCommit, currentValue: flag(segs.gitCommit) },
			],
		},
		{
			label: copy.sections.runtime,
			items: [
				{ id: "runtime", label: copy.labels.runtime, currentValue: flag(segs.runtime) },
				{ id: "context", label: copy.labels.context, currentValue: flag(segs.context) },
				{ id: "contextBar", label: copy.labels.contextBar, currentValue: flag(segs.contextBar) },
				{ id: "liveTps", label: copy.labels.liveTps, currentValue: flag(segs.liveTps) },
			],
		},
		{
			label: copy.sections.usage,
			items: [
				{ id: "tokens", label: copy.labels.tokens, currentValue: flag(segs.tokens) },
				{ id: "cost", label: copy.labels.cost, currentValue: flag(segs.cost) },
			],
		},
		{
			label: copy.sections.other,
			items: [
				{ id: "extensionStatuses", label: copy.labels.extensionStatuses, currentValue: flag(segs.extensionStatuses) },
				{ id: "extensionSegments", label: copy.labels.extensionSegments, currentValue: flag(segs.extensionSegments) },
				{ id: "capitalizeProviderName", label: copy.labels.capitalizeProviderName, currentValue: flag(segs.capitalizeProviderName) },
				{ id: "nerdIconSpacing", label: copy.labels.nerdIconSpacing, currentValue: flag(segs.nerdIconSpacing) },
			],
		},
	];
}

function buildTelemetryItems(config: OpenTuiConfig, copy: SettingsCopy): SettingGroup[] {
	const telemetry = config.telemetry;
	const flag = (value: boolean) => value ? copy.values.on : copy.values.off;
	return [
		{ items: [{ id: "enabled", label: copy.labels.enabled, currentValue: flag(telemetry.enabled) }] },
		{
			label: copy.sections.measurements,
			items: [
				{ id: "tps", label: "TPS", currentValue: flag(telemetry.tps) },
				{ id: "ttft", label: "TTFT", currentValue: flag(telemetry.ttft) },
				{ id: "duration", label: copy.labels.totalDuration, currentValue: flag(telemetry.duration) },
				{ id: "tokens", label: copy.labels.tokenCounts, currentValue: flag(telemetry.tokens) },
				{ id: "stalls", label: copy.labels.stallDetails, currentValue: flag(telemetry.stalls) },
				{ id: "cost", label: copy.labels.costRate, currentValue: flag(telemetry.cost) },
			],
		},
	];
}

function buildItems(tab: Tab, config: OpenTuiConfig) {
	const copy = COPY[config.settingsLanguage];
	const groups = {
		features: buildFeaturesItems, icons: buildIconsItems,
		segments: buildSegmentsItems, telemetry: buildTelemetryItems,
	}[tab](config, copy);
	const hints: Record<string, string> = {
		enabled: tab === "telemetry" ? tr("显示每轮回答的运行统计", "Show per-turn statistics") : tr("启用 OpenTUI 输入框和状态栏", "Use the OpenTUI editor and footer"),
		header: tr("开启后由 OpenTUI 接管首页", "Use the OpenTUI header instead of the Skin home"),
		settingsLanguage: tr("切换自定义界面的语言", "Language for custom panels"),
		thinkingPeek: tr("生成时显示的思考摘要行数", "Lines of reasoning shown while generating"),
		copyButtons: tr("在全屏模式显示复制按钮", "Show copy buttons in fullscreen mode"),
		toolView: tr("选择工具调用的展开方式", "Choose the layout of tool calls"),
		inlineFooter: tr("将状态栏放入输入框边框", "Place the footer inside the editor frame"),
		mode: tr("选择图标字体或字符集", "Choose an icon font or character set"),
		cursorStyle: tr("设置输入框中的光标形状", "Change the editor cursor shape"),
	};
	return groups.flatMap(group => group.items.map(item => ({ ...item, description: hints[item.id] ?? group.label })));
}

function handleSettingChange(
	tab: Tab,
	itemId: string,
	config: OpenTuiConfig,
): OpenTuiConfig {
	if (tab === "features") {
		if (itemId === "enabled") return toggleEnabled(config);
		if (itemId === "header") return { ...config, header: !config.header };
		if (itemId === "inlineFooter") return { ...config, inlineFooter: !config.inlineFooter };
		if (itemId === "copyButtons") return { ...config, copyButtons: !config.copyButtons };
		if (itemId === "settingsLanguage") return toggleLanguage(config);
		if (itemId === "thinkingPeek") return cycleThinkingPeek(config);
		if (itemId === "toolView") {
			return { ...config, toolView: { ...config.toolView, mode: config.toolView.mode === "native" ? "compact" : "native" } };
		}
		if (itemId === "extensionTools") {
			return { ...config, toolView: { ...config.toolView, extensionTools: !config.toolView.extensionTools } };
		}
	}
	if (tab === "icons") {
		if (itemId === "mode") return cycleIconMode(config);
		if (itemId === "cursorStyle") return cycleCursorStyle(config);
	}
	if (tab === "segments") {
		return toggleSetting(config, itemId as keyof OpenTuiConfig["footerSegments"]);
	}
	if (tab === "telemetry") {
		return toggleTelemetry(config, itemId as keyof OpenTuiConfig["telemetry"]);
	}
	return config;
}

export function registerSettingsCommand(
	pi: ExtensionAPI,
	hooks: {
		getConfig: () => OpenTuiConfig;
		onConfigChanged: (config: OpenTuiConfig) => void;
		onOverlayClosed?: () => void;
	},
): void {
	async function open(ctx: ExtensionContext, nested: boolean) {
		if (!ctx.hasUI) return;
		let config = { ...hooks.getConfig(), settingsLanguage: prefs.language };
		try {
			await compactSettings(ctx, nested, {
				title: "OpenTUI",
				tabs: () => TABS.map(tab => COPY[config.settingsLanguage].tabs[tab]),
				items: index => buildItems(TABS[index], config),
				change(index, id) {
					const next = handleSettingChange(TABS[index], id, config);
					if (next.settingsLanguage !== prefs.language) savePreferences({language:next.settingsLanguage});
					hooks.onConfigChanged(next);
					config = next;
				},
			});
		} finally {
			// Rebuild the editor only after Pi has restored focus.
			hooks.onOverlayClosed?.();
		}
	}
	provideSettings(pi, () => ({ editor: hooks, panels: { "open-tui": open } }));
	pi.registerCommand("open-tui", {
		description: "Open the open-tui settings UI",
		handler: (_args, ctx) => open(ctx, false),
	});
}
