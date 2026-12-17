import { tr } from "../settings/preferences.ts";
import { catchOutside } from "../integrations/outside.ts";
import { type ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	Image,
	getCapabilities,
	getCellDimensions,
	getImageDimensions,
	matchesKey,
	truncateToWidth,
	visibleWidth,
	type TuiMouseEvent,
} from "@earendil-works/pi-tui";

import { type Picture, type Source, localImage, readBackups, thumbnail } from "./sources.ts";
type Size = { widthPx: number; heightPx: number };
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x));

// Work in image pixels. Fit never magnifies a small screenshot. At actual size,
// one source pixel represents one terminal pixel, subject to whole-cell rounding.
export function viewport(size: Size, cell: Size, columns: number, rows: number, zoom: number) {
	const maxCols = Math.max(1, Math.floor(columns * 0.84) - 4);
	const maxRows = Math.max(1, Math.floor(rows * 0.9) - 4);
	const originalX = size.widthPx / cell.widthPx,
		originalY = size.heightPx / cell.heightPx;
	const fit = Math.min(1, maxCols / originalX, maxRows / originalY);
	const scale = zoom || fit;
	const fullW = Math.max(1, Math.round(originalX * scale)),
		fullH = Math.max(1, Math.round(originalY * scale));
	const cols = Math.min(maxCols, fullW),
		height = Math.min(maxRows, fullH);
	return {
		fit,
		scale,
		cols,
		height,
		fullW,
		fullH,
		width: Math.min(columns, Math.max(Math.min(columns - 2, 36), cols + 4)),
	};
}

type Box = ReturnType<typeof viewport>;
export function placement(line: string, source: Size, box: Box, panX: number, panY: number) {
	if (!/,c=\d+,r=\d+/.test(line)) return line;
	const { cols, height, fullW, fullH } = box;
	const w = Math.max(1, Math.round((source.widthPx * cols) / fullW)),
		h = Math.max(1, Math.round((source.heightPx * height) / fullH));
	const x = Math.round((source.widthPx - w) * panX),
		y = Math.round((source.heightPx - h) * panY);
	const crop = cols === fullW && height === fullH ? "" : ",x=" + x + ",y=" + y + ",w=" + w + ",h=" + h;
	return line.replace(/,c=\d+,r=\d+/, ",c=" + cols + ",r=" + height + crop);
}

// Herdr can send three adjacent SGR wheel reports for one notch. Limit
// same-direction bursts locally, without delaying a direction change.
export function createWheelZoom() {
	let last = -Infinity;
	let direction = 0;
	return (delta: number, now: number, current: number, fit: number, max: number) => {
		const sign = Math.sign(delta);
		if (!sign || (direction === sign && now - last < 24)) return undefined;
		last = now;
		direction = sign;
		const next = clamp(current * 2 ** (-sign / 6), fit / 2, max);
		// Restore automatic fitting on a round trip, including future resizes.
		return Math.abs(next - fit) < 1e-8 ? 0 : next;
	};
}

export async function zoom(ctx: ExtensionContext, items: Source[], start = items.length - 1) {
	if (!items.length || !getCapabilities().images)
		return ctx.ui.notify(
			tr("没有可预览的图片或终端不支持图片", "No preview available in this terminal"),
			"info",
		);
	let width = () => 36,
		stop: (() => void) | undefined,
		close: () => void,
		terminal: unknown;
	await ctx.ui.custom<void>(
		(tui, theme, _, done) => {
			close = done;
			terminal = tui.terminal;
			const kitty = getCapabilities().images === "kitty";
			let i = start,
				scale = 0,
				panX = 0.5,
				panY = 0.5;
			let pic: Picture | undefined,
				size: Size | undefined,
				view: Image | undefined,
				renderWidth = 0,
				renderHeight = 0;
			const wheelZoom = createWheelZoom();
			let drag: { x: number; y: number; px: number; py: number } | undefined;
			const buttons: { x: number; end: number; key: string }[] = [];
			function open() {
				const item = items[i];
				pic = typeof item === "string" ? (localImage(item) ?? readBackups(ctx).get(item)) : item;
				size = (pic && getImageDimensions(pic.data, pic.mimeType)) || undefined;
				scale = 0;
				panX = panY = 0.5;
				view = undefined;
				renderWidth = 0;
			}
			open();
			const layout = () =>
				viewport(
					size ?? { widthPx: 140, heightPx: 50 },
					getCellDimensions(),
					tui.terminal.columns,
					tui.terminal.rows,
					scale,
				);
			width = () => layout().width;
			function action(key: string) {
				if (key === "q" || matchesKey(key, "escape")) return done();
				const b = layout();
				if (key === "+" || key === "=" || key === "-") {
					const max = kitty ? 8 : b.fit;
					const levels = [
						...new Set([b.fit / 2, b.fit * 0.75, b.fit, 1, 2, 4, 8].filter((x) => x <= max)),
					].sort((a, b) => a - b);
					const next =
						key === "-"
							? levels.findLast((x) => x < b.scale - 0.00001)
							: levels.find((x) => x > b.scale + 0.00001);
					if (next) scale = next === b.fit ? 0 : next;
				} else if (key === "0" || key === "1") {
					scale = key === "1" && kitty ? 1 : 0;
					panX = panY = 0.5;
				} else if (key === "a" || key === "d")
					panX = clamp(panX + ((key === "a" ? -1 : 1) * b.cols) / 4 / Math.max(1, b.fullW - b.cols), 0, 1);
				else if (key === "w" || key === "s")
					panY = clamp(
						panY + ((key === "w" ? -1 : 1) * b.height) / 4 / Math.max(1, b.fullH - b.height),
						0,
						1,
					);
				else {
					const delta =
						key === "prev" || matchesKey(key, "left")
							? -1
							: key === "next" || matchesKey(key, "right")
								? 1
								: 0;
					if (!delta || items.length < 2) return;
					i = (i + delta + items.length) % items.length;
					open();
				}
				tui.requestRender();
			}
			let footer = 0,
				closeX = -1;
			return {
				dispose() {
					stop?.();
				},
				invalidate() {
					view?.invalidate();
				},
				render(w) {
					const b = layout();
					// Kitty placement changes only the crop and cell geometry. Keep the image ID
					// and transmission generation stable across zoom, pan and resize.
					if (!view || (!kitty && (renderWidth !== b.cols + 2 || renderHeight !== b.height))) {
						renderWidth = b.cols + 2;
						renderHeight = b.height;
						view = pic && thumbnail(pic, b.cols, b.height);
					}
					const source = view?.render(renderWidth);
					const raw = source?.[0] ?? "";
					const graphic =
						kitty && size && raw.includes("\x1b_G") ? placement(raw, size, b, panX, panY) : undefined;
					const lines = graphic ? [graphic, ...Array(b.height - 1).fill("")] : (source ?? ["—"]);
					const accent = (s: string) => theme.fg("accent", s),
						edge = (s: string) => theme.fg("borderMuted", s);
					const rule = (a: string, z: string) => edge(a + "─".repeat(Math.max(0, w - 2)) + z);
					const title =
						accent(" ") +
						(items.length > 1 ? " " + (i + 1) + "/" + items.length + "  " : " ") +
						theme.fg(
							"dim",
							size ? size.widthPx + " × " + size.heightPx : tr("图片失效", "Image unavailable"),
						);
					const heading = truncateToWidth(title, Math.max(1, w - 9));
					closeX = w - 4;
					const head =
						edge("╭─ ") +
						heading +
						edge(" " + "─".repeat(Math.max(0, w - 9 - visibleWidth(heading))) + " ") +
						theme.fg("muted", "") +
						edge(" ─╮");
					const result = [truncateToWidth(head, w)];
					const x = Math.max(0, Math.floor((w - 2 - b.cols) / 2));
					for (const l of lines) {
						const textWidth = l.includes("\x1b_G") || l.includes("1337;File=") ? 0 : visibleWidth(l);
						result.push(
							edge("│") + " ".repeat(x) + l + " ".repeat(Math.max(0, w - 2 - x - textWidth)) + edge("│"),
						);
					}
					buttons.length = 0;
					const gap = w >= 34 ? 3 : w >= 26 ? 2 : 1;
					const groupGap = w >= 48 ? 7 : w >= 34 ? 5 : 3;
					const controls: [string, string, number][] = [
						["-", "", 0],
						["", Math.round(100 * b.scale) + "%", gap],
						["+", "", gap],
						["0", "󰊓", groupGap],
					];
					if (kitty && w >= (items.length > 1 ? 40 : 28)) controls.push(["1", "1:1", gap + 1]);
					if (items.length > 1 && w >= 24) controls.push(["prev", "", groupGap], ["next", "", gap]);
					const total = controls.reduce((n, [, label, pad]) => n + visibleWidth(label) + pad, 0);
					let bar = " ".repeat(Math.max(0, Math.floor((w - 2 - total) / 2)));
					for (const [key, label, pad] of controls) {
						bar += " ".repeat(pad);
						const start = 1 + visibleWidth(bar);
						if (key) buttons.push({ key, x: start - 1, end: start + visibleWidth(label) + 1 });
						bar += key ? accent(label) : theme.bold(label);
					}
					footer = result.length;
					const clipped = truncateToWidth(bar, Math.max(1, w - 2));
					result.push(
						edge("│") + clipped + " ".repeat(Math.max(0, w - 2 - visibleWidth(clipped))) + edge("│"),
						rule("╰", "╯"),
					);
					return result;
				},
				handleMouse(e: TuiMouseEvent) {
					if (e.type === "wheel" && e.wheelDelta) {
						const b = layout();
						const next = wheelZoom(e.wheelDelta, performance.now(), b.scale, b.fit, kitty ? 8 : b.fit);
						if (next === undefined || next === scale) return { handled: true, render: false };
						scale = next;
						return { handled: true, render: true };
					}
					if (e.button !== "left") return;
					if (e.type === "press") {
						if (e.y >= 1 && e.y < footer) drag = { x: e.x, y: e.y, px: panX, py: panY };
						return { handled: true, capture: true, render: false };
					}
					if (e.type === "drag" && drag) {
						const b = layout();
						if (b.fullW > b.cols) panX = clamp(drag.px + (drag.x - e.x) / (b.fullW - b.cols), 0, 1);
						if (b.fullH > b.height) panY = clamp(drag.py + (drag.y - e.y) / (b.fullH - b.height), 0, 1);
						return { handled: true, render: true };
					}
					if (e.type === "release") drag = undefined;
					if (e.type === "click") {
						if (e.y === 0) {
							if (Math.abs(e.x - closeX) <= 1) done();
						} else if (e.y === footer) {
							const button = buttons.find((t) => e.x >= t.x && e.x < t.end);
							if (button) action(button.key);
						} else done();
					}
					return { handled: true };
				},
				handleInput: action,
			};
		},
		{
			overlay: true,
			overlayOptions: {
				get width() {
					return width();
				},
				anchor: "center",
			},
			onHandle(handle) {
				stop = catchOutside(handle, close, terminal);
			},
		},
	);
}
