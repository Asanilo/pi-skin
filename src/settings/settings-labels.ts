import { tr } from "./preferences.ts";
import type { TidyConfig } from "../../tidy/src/config.ts";

export function display(value: boolean | string | number) {
	if (typeof value === "boolean") return value ? tr("● 开", "● On") : tr("○ 关", "○ Off");
	const names: Record<string, [string, string]> = {
		__follow_style__: ["跟随默认", "Inherit"],
		rail: ["横线", "Rules"],
		frame: ["圆角框", "Frame"],
		off: ["关", "Off"],
		left: ["居左", "Left"],
		right: ["居右", "Right"],
		inline: ["紧凑", "Inline"],
		split: ["分隔", "Split"],
		live: ["实时", "Live"],
		afterRun: ["完成后", "After run"],
		streaming: ["流式", "Streaming"],
		final: ["完成后", "Final"],
		block: ["方块", "Block"],
		bar: ["竖线", "Bar"],
		underline: ["下划线", "Underline"],
	};
	return names[value] ? tr(...names[value]) : String(value);
}
export const fields: Record<
	"Messages" | "Tools" | "Content" | "Advanced",
	[keyof TidyConfig, string, string][]
> = {
	Advanced: [["enabled", "启用消息整理", "Enable Tidy"]],
	Messages: [
		["userMessageStyle", "用户消息", "User frame"],
		["userMessageAlign", "用户对齐", "Alignment"],
		["userMessageFill", "用户消息铺满", "Full width"],
		["finalReplyStyle", "助手回复", "Reply frame"],
		["style", "默认边框", "Default frame"],
		["userMessageTime", "用户时间", "Timestamp"],
		["messageHeaderStyle", "标题样式", "Header style"],
		["replyMetrics", "回复速度", "Reply speed"],
		["icons", "消息图标", "Icons"],
		["cleanCopy", "复制时去边框", "Clean copy"],
		["frameMessages", "系统消息边框", "System frames"],
	],
	Tools: [
		["collapseTurns", "过程折叠", "Fold turns"],
		["groupTools", "合并工具调用", "Group tools"],
		["groupOpen", "默认展开工具组", "Expand groups"],
		["foldedReplyGap", "折叠后留白", "Reply gap"],
		["bashResultLines", "命令输出行数", "Output lines"],
		["writeLines", "写入预览行数", "Write lines"],
		["toolRowLines", "调用摘要行数", "Call lines"],
		["highlightBash", "命令高亮", "Shell colors"],
		["splitDiff", "并排差异", "Split diff"],
		["diffLines", "差异预览行数", "Diff lines"],
		["diffContext", "差异上下文", "Diff context"],
		["dedupeErrors", "合并重复报错", "Group errors"],
		["backgroundJobs", "后台任务状态", "Job status"],
		["hideJobNotifications", "隐藏重复通知", "Hide duplicates"],
	],
	Content: [
		["codeBlocks", "代码块边框", "Code frames"],
		["hexSwatches", "颜色样本", "Color swatches"],
		["renderMarkdown", "读写 Markdown 预览", "Markdown files"],
		["renderLatex", "LaTeX 文件与环境", "LaTeX files & environments"],
	],
};
