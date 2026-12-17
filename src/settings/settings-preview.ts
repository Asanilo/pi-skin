import type { Theme } from "@earendil-works/pi-coding-agent";
import { pinLine } from "../messages/messages.ts";
import { paint } from "../../tidy/src/draw/paint.ts";
import { visibleWidth } from "@earendil-works/pi-tui";
import { drawFrame, labeledTopBorder, messageHeader } from "../../tidy/src/draw/frame-draw.ts";
import { modelFields } from "../../open-tui/extensions/open-tui/footer.ts";
import { resolveGlyphs } from "../../open-tui/extensions/open-tui/icons.ts";
import { prefs, tr } from "./preferences.ts";
import { state } from "../../render/src/core/state.ts";
import type { SettingsLinks } from "./settings-links.ts";

// Fixed examples. Never read the transcript, send a prompt, or start a renderer job.
export function preview(
	page: string,
	{ tidy, editor }: SettingsLinks,
	theme: Theme,
	width: number,
	pins: boolean,
) {
	const accent = (s: string) => theme.fg("accent", s);
	const dim = (s: string) => theme.fg("muted", s);
	const config = tidy?.config;
	if (page === "Messages" && config) {
		const bubble = (user: boolean) => {
			const style = user ? config.userMessageStyle : config.finalReplyStyle;
			const body = user
				? tr("测试通过了吗？", "Did the tests pass?")
				: tr("全部通过了。", "All tests passed.");
			if (!config.enabled || style === "off") return [body];
			const w = user && !config.userMessageFill ? Math.min(width, 25) : width;
			const align = user ? config.userMessageAlign : "left";
			const color = user ? config.messageBorderColors.user : config.messageBorderColors.assistant;
			const name = user ? (config.icons ? "" : tr("我", "Me")) : "Pi";
			const stamp =
				user && !config.userMessageTime ? "" : !user && config.replyMetrics ? "14:22 48t/s" : "14:22";
			const { label, lead } = messageHeader(
				theme,
				color,
				paint(theme, color, name),
				dim(stamp),
				config.messageHeaderStyle,
				w,
			);
			const head = label + dim(config.icons ? "  \u{f0192}" : "  Copy");
			const rail = style === "rail";
			const lines = drawFrame([" " + body], w, theme, color, undefined, rail);
			lines[0] = labeledTopBorder(w, theme, color, head, align, lead, visibleWidth(head), rail);
			if (pins && prefs.showPins) lines[0] = pinLine(lines, false)?.painted ?? lines[0];
			return lines.map((s) => " ".repeat(align === "right" ? width - w : 0) + s);
		};
		return [...bubble(true), "", ...bubble(false)];
	}
	if (page === "Editor" && editor) {
		const c = editor.getConfig(),
			f = c.footerSegments;
		const fields = modelFields(
			theme,
			{ provider: "Pi", model: "Mini", effort: "high" },
			resolveGlyphs(c.icons.mode),
		);
		const line = prefs.frame ? dim("─".repeat(width)) : "";
		return [
			[f.cwd && "~/Code", f.gitBranch && " main", f.context && "16%"].filter(Boolean).join("   "),
			line,
			tr("你好，Pi", "Hello Pi") + accent({ block: "█", bar: "▏", underline: "_" }[c.cursorStyle]),
			c.copyButtons ? dim(" [Copy]") : "",
			line,
			fields.modelBlock,
			dim(
				[f.liveTps && "48 t/s", prefs.stats && f.tokens && "↑ 1k ↓ 40", prefs.stats && f.cost && "$0.01"]
					.filter(Boolean)
					.join("   "),
			),
		];
	}
	if (page === "Tools" && config) {
		const summary = dim(config.collapseTurns === "live" ? "▸ running  2s" : "▸ 2 calls  ·  2s");
		const calls = config.groupTools && !config.groupOpen ? [dim("▸ read × 2")] : ["read  a.ts", "read  b.ts"];
		return [
			...(config.collapseTurns === "off" || !config.enabled ? calls : [summary]),
			...(config.foldedReplyGap ? [""] : []),
			tr("检查完成。", "Checks complete."),
			"",
			config.highlightBash ? accent("$ npm test") : "$ npm test",
			...["✓ parser", "✓ layout", "✓ copy"].slice(0, config.bashResultLines),
		];
	}
	if (page === "Content") {
		if (!state.enabled)
			return [dim(tr("使用 Pi 默认 Markdown", "Pi default Markdown")), "", "", "", "", "", ""];
		return [
			state.math === "off"
				? "$$ x^2 + y^2 $$"
				: accent("x² + y²") +
					dim(state.math === "final" ? tr("   完成后", "   Final") : tr("   流式", "   Streaming")),
			"",
			(state.lineNumbers ? dim("1 │ ") : "") + "const n = " + accent("42"),
			"",
			state.cards ? "╭─ Pi ───── 42 ─╮" : " Pi  │  42",
			state.cards ? "╰───────────────╯" : "",
			state.markdownImages ? accent("  lake.png") : dim("[image: lake]"),
		];
	}
	return [];
}
