import { VERSION, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { tr } from "../settings/preferences.ts";

export const supportedPi = "1.10.0";
export const compatible = VERSION === supportedPi;
export function warnIfUnsupported(ctx: ExtensionContext) {
	if (!compatible && ctx.mode === "tui" && ctx.hasUI)
		ctx.ui.notify(
			tr(
				`Pi Skin 适配 Pi ${supportedPi}。当前为 ${VERSION}，已停用增强渲染、消息钩子、更新提示接管和滚轮适配。`,
				`Pi Skin targets Pi ${supportedPi}. On ${VERSION}, rich rendering, message hooks, update routing and wheel filtering are disabled.`,
			),
			"warning",
		);
}
