import {
	allocateImageId,
	getCapabilities,
	renderImage,
	getCellDimensions,
	parseColor,
	type Color,
} from "@earendil-works/pi-tui";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { pixels } from "../scenery.ts";
import { colors, drawFox, W, H, type Dot, type Pose as Still } from "./art.ts";
import { W as scarfW, H as scarfH, colors as scarfColors, drawScarf, type Pose } from "./sprites.ts";
import { rest } from "./motion.ts";
import { pixelFrame } from "./png.ts";

const inks = Object.fromEntries(Object.entries(colors).map(([k, hex]) => [k, parseColor(hex)])) as Record<
	Dot,
	Color
>;

// Keep the original character grid on large terminals. Only reduce it for
// narrow panes and the small settings thumbnails.
export function characterFox(theme: Theme, pose: Still, width: number, rows: number) {
	const grid = drawFox(pose, width, rows * 2);
	return pixels(
		theme,
		grid.map((row) => row.map((k) => k && inks[k])),
	);
}

const scarfInks = scarfColors.map((hex) => (hex ? parseColor("#" + hex) : undefined));
export function scarfCharacters(theme: Theme, pose: Pose, width: number, rows: number) {
	return pixels(
		theme,
		drawScarf(pose, width, rows * 2).map((row) => Array.from(row, (i) => scarfInks[i])),
	);
}

type Frame = { still: Still } | { pose: Pose; graphics: boolean };
export function foxRenderer() {
	const cache = new Map<
		Pose | Still,
		{ lines: string[]; width: number; image: boolean; interactive: true }
	>();
	let previousKey = "";
	function render(theme: Theme, frame: Frame, cols: number, rows: number) {
		const cell = getCellDimensions();
		const animated = "pose" in frame;
		const pose = animated ? frame.pose : frame.still;
		const w = animated ? scarfW : W,
			h = animated ? scarfH : H;
		const usePixels = animated && frame.graphics && getCapabilities().images === "kitty";
		const ratio = cell.widthPx / cell.heightPx;
		const width = Math.max(1, Math.min(w, cols, Math.round((rows * w) / (h * ratio))));
		const height = Math.max(1, Math.min(rows, h / 2, Math.round((width * h * ratio) / w)));
		const key = [width, height, ratio, animated, usePixels, theme.getColorMode()].join(":");
		if (key !== previousKey) {
			cache.clear();
			previousKey = key;
		}
		let art = cache.get(pose);
		if (art) return art;
		if (usePixels) {
			const png = pixelFrame(frame.pose);
			const placement = renderImage(png.data, png, {
				maxWidthCells: width,
				maxHeightCells: height,
				imageId: allocateImageId(),
				moveCursor: false,
			});
			if (placement) {
				const lines = Array<string>(placement.rows).fill("");
				lines[0] = placement.sequence;
				art = { lines, width: placement.columns, image: true, interactive: true };
			}
		}
		art ??= {
			lines: animated
				? scarfCharacters(theme, frame.pose, width, height)
				: characterFox(theme, frame.still, width, height),
			width,
			image: false,
			interactive: true,
		};
		cache.set(pose, art);
		return art;
	}
	return {
		render,
		release() {
			for (const p of cache.keys()) if (p !== rest) cache.delete(p);
		},
	};
}
