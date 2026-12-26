import { VERSION, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { tr } from "../settings/preferences.ts";

const tested = ["1.10.0", "1.11.0", "1.12.0"];
export const supportedPi = tested.join(" || ");
export const compatible = tested.includes(VERSION);
export const plainFileCompletions = compatible && VERSION !== "1.10.0";
export function warnIfUnsupported(ctx: ExtensionContext) {
	if (!compatible && ctx.mode === "tui" && ctx.hasUI)
		ctx.ui.notify(
			tr(
				`Pi Skin 适配 Pi ${tested.join(", ")}。当前为 ${VERSION}，已停用增强渲染、消息钩子、更新提示接管和滚轮适配。`,
				`Pi Skin targets Pi ${tested.join(", ")}. On ${VERSION}, rich rendering, message hooks, update routing and wheel filtering are disabled.`,
			),
			"warning",
		);
}
