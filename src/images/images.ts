import { tr } from "../settings/preferences.ts";
import { plainFileCompletions } from "../integrations/pi.ts";
import type { ExtensionContext, ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { getCapabilities, truncateToWidth, type TuiMouseEvent } from "@earendil-works/pi-tui";

import {
	type Picture,
	type Source,
	editorPaths,
	messageSources,
	localImage,
	readBackups,
	thumbnail,
} from "./sources.ts";
import { zoom } from "./viewer.ts";
export function gallery(items: Source[], ctx: ExtensionContext, pending = false) {
	if (!items.length) return;
	let backups: Map<string, Picture> | undefined;
	const views = items.map((item) => {
		if (!getCapabilities().images) return;
		const pic =
			typeof item === "string"
				? (localImage(item) ?? (pending ? undefined : (backups ??= readBackups(ctx)).get(item)))
				: item;
		return pic && thumbnail(pic);
	});
	if (pending && !views.some(Boolean)) return;
	const boxes: { x: number; y: number; w: number; h: number; i: number }[] = [];
	return {
		count: items.length,
		invalidate() {
			for (const v of views) v?.invalidate();
		},
		render(w: number, right = false) {
			boxes.length = 0;
			const rows: string[] = [];
			views.forEach((v, i) => {
				if (!v || w < 5 || !getCapabilities().images) {
					if (!pending) rows.push(truncateToWidth("[Image #" + (i + 1) + "]", w));
					return;
				}
				const lines = v.render(w);
				const seq = lines.find((l) => l.includes("\x1b_G") || l.includes("1337;File=")) ?? "";
				const cols = Number(/(?:,c=|;width=)(\d+)/.exec(seq)?.[1] ?? Math.min(22, w));
				const x = right ? Math.max(0, w - cols - 2) : 0;
				if (seq) boxes.push({ x, y: rows.length, w: cols, h: lines.length, i });
				rows.push(...lines.map((l) => (l ? " ".repeat(x) + l : l)));
			});
			return rows;
		},
		handleMouse(event: TuiMouseEvent) {
			if (event.button !== "left" || event.type !== "click" || event.shift || event.ctrl || event.alt) return;
			const box = boxes.find(
				(b) => event.x >= b.x && event.x < b.x + b.w && event.y >= b.y && event.y < b.y + b.h,
			);
			if (!box) return;
			void zoom(ctx, items, box.i);
			return { handled: true };
		},
	};
}

export function installImages(pi: ExtensionAPI) {
	pi.on("session_start", (_, ctx) => {
		if (ctx.mode !== "tui" || !ctx.hasUI || !getCapabilities().images) return;
		ctx.ui.setWidget("pi-skin:images", () => {
			let previous = "",
				previousPaths = "",
				view: ReturnType<typeof gallery>;
			return {
				invalidate() {
					view?.invalidate();
				},
				handleMouse(e) {
					return view?.handleMouse(e);
				},
				render(width) {
					const text = ctx.ui.getEditorText();
					if (text !== previous) {
						previous = text;
						const paths = editorPaths(text, ctx.cwd, plainFileCompletions);
						const key = paths.join("\0");
						if (key !== previousPaths) {
							previousPaths = key;
							view = gallery(paths, ctx, true);
						}
					}
					return view?.render(width) ?? [];
				},
			};
		});
	});
	pi.on("session_shutdown", (_, ctx) => {
		if (ctx.mode === "tui") ctx.ui.setWidget("pi-skin:images", undefined);
	});
	pi.registerCommand("images", {
		description: tr("查看当前分支图片，左右切换，Esc 退出", "Branch images · ← → switch · Esc close"),
		async handler(_, ctx) {
			if (ctx.mode !== "tui" || !ctx.hasUI) return;
			const items = ctx.sessionManager
				.getBranch()
				.flatMap((e) => (e.type === "message" ? messageSources(e.message, ctx.cwd) : []));
			await zoom(ctx, items);
		},
	});
}
