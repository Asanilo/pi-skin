import { tr } from "../../../src/settings/preferences.ts";
import { compactSettings } from "../../../src/ui/compact-settings.ts";
import { readConfig, updateConfig } from "../../../src/settings/config.ts";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { state, type MathMode } from "../core/state.ts";

export const switches = () =>
	[
		[
			"enabled",
			tr("Markdown 增强", "Rich Markdown"),
			tr("替换助手消息的 Markdown 显示", "Rich assistant messages"),
		],
		[
			"cards",
			tr("卡片表格", "Card tables"),
			tr("主题色斑马纹和单元格换行", "Alternating rows and cell wrapping"),
		],
		[
			"markdownImages",
			tr("Markdown 图片", "Markdown images"),
			tr("只预览本地图片标记，裸路径和网络地址跳过", "Preview local Markdown images only"),
		],
		["lineNumbers", tr("代码行号", "Line numbers"), tr("在代码块左侧显示行号", "Number code block lines")],
		[
			"mermaid",
			tr("Mermaid 图表", "Mermaid diagrams"),
			tr("使用本地可用的图表引擎", "Use local diagram renderer"),
		],
	] as const;
export const modes: MathMode[] = ["streaming", "final", "off"];

export function loadSettings() {
	try {
		const config = readConfig();
		for (const [key] of switches()) {
			const value = key === "cards" ? config.tables : config.betterRender?.[key];
			if (typeof value === "boolean") state[key] = value;
		}
		if (modes.includes(config.betterRender?.math)) state.math = config.betterRender.math;
	} catch {
		/* defaults */
	}
}
export function saveSettings(ctx: ExtensionContext) {
	try {
		const { enabled, markdownImages, lineNumbers, mermaid, math } = state;
		updateConfig({
			tables: state.cards,
			betterRender: { enabled, markdownImages, lineNumbers, mermaid, math },
		});
	} catch {
		ctx.ui.notify(
			tr(
				"无法保存 pi-skin.json，本次设置仅在当前会话生效",
				"Cannot save pi-skin.json. Changes are session-only",
			),
			"warning",
		);
	}
}
export async function settingsPanel(
	ctx: ExtensionContext,
	refresh: () => void,
	clear: () => void,
	status: () => string,
	nested = false,
) {
	const labels = [tr("流式", "Streaming"), tr("完成后", "Final"), tr("关闭", "Off")];
	await compactSettings(ctx, nested, {
		title: "Better Render",
		status,
		items() {
			const rows = switches().map(([key, label, description]) => ({
				id: String(key),
				label,
				description,
				currentValue: state[key] ? tr("开", "On") : tr("关", "Off"),
			}));
			rows.splice(3, 0, {
				id: "math",
				label: tr("公式渲染", "Math rendering"),
				description: tr("按流式进度或等待整条消息完成后绘制", "Choose when to render formulas"),
				currentValue: labels[modes.indexOf(state.math)],
			});
			rows.push({
				id: "clear",
				label: tr("清理渲染缓存", "Clear cache"),
				description: tr("清空公式、图像与 Markdown 缓存", "Clear math, image and Markdown cache"),
				currentValue: tr("执行", "Run"),
			});
			return rows;
		},
		change(_, id, step) {
			if (id === "clear") {
				clear();
				ctx.ui.notify(tr("已清理渲染缓存", "Cache cleared"), "info");
			} else {
				if (id === "math")
					state.math = modes[(modes.indexOf(state.math) + step + modes.length) % modes.length];
				for (const [key] of switches()) if (key === id) state[key] = !state[key];
				saveSettings(ctx);
			}
			refresh();
		},
	});
}
