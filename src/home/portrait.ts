import { getImageDimensions, getCellDimensions, getCapabilities } from "@earendil-works/pi-tui";
import type { Placement } from "../settings/preferences.ts";
import { localImage, thumbnail, type Picture } from "../images/sources.ts";

// Cache each frame at the current terminal size. Moving the picture only
// changes its placement, so the encoded image and its Kitty ID stay valid.
function portraitImage(pic: Picture) {
	let key = "",
		image: ReturnType<typeof thumbnail> | undefined;
	return {
		invalidate() {
			image?.invalidate();
		},
		render(cols: number, rows: number) {
			const cell = getCellDimensions();
			const next = [cols, rows, cell.widthPx, cell.heightPx, getCapabilities().images].join(":");
			if (!image || key !== next) {
				key = next;
				image = thumbnail(pic, cols, rows);
			}
			return image.render(cols + 2);
		},
	};
}

export function portraitArt(
	frame: ReturnType<typeof portraitImage>,
	size: { widthPx: number; heightPx: number },
	width: number,
	height: number,
	position: Placement,
) {
	const { portraitScale, portraitX, portraitY } = position;
	const stacked = getCapabilities().images !== "kitty";
	const cols = Math.min(Math.round((32 * portraitScale) / 100), width - (stacked ? 2 : 21));
	const rows = Math.min(Math.round((16 * portraitScale) / 100), height - (stacked ? 28 : 11));
	if (cols < 4 || rows < 3) return;
	const lines = frame.render(cols, rows);
	const cell = getCellDimensions();
	const span = Math.round((lines.length * cell.heightPx * size.widthPx) / (size.heightPx * cell.widthPx));
	const actual = Number(/,c=(\d+)/.exec(lines[0])?.[1]) || Math.max(1, Math.min(span, cols));
	return { lines, width: actual, image: true, stacked, offset: { x: portraitX, y: portraitY } };
}

// The idle picture is frame zero. A clip supplies its own return motion.
export function portraitFrames(idle: Picture, clip: unknown) {
	const size = getImageDimensions(idle.data, idle.mimeType);
	const base = [{ image: portraitImage(idle), ms: 0 }];
	if (!size || !Array.isArray(clip) || clip.length > 32) return base;
	const frames = [...base];
	const cache = new Map<string, ReturnType<typeof portraitImage>>();
	let bytes = 0;
	for (const step of clip) {
		if (typeof step?.file !== "string" || !Number.isFinite(step.ms) || step.ms < 80 || step.ms > 5000)
			return base;
		let image = cache.get(step.file);
		if (!image) {
			const pic = localImage(step.file);
			if (!pic || pic.mimeType !== "image/png") return base;
			bytes += pic.data.length;
			const next = getImageDimensions(pic.data, pic.mimeType);
			if (bytes > 32 * 1024 * 1024 || next?.widthPx !== size.widthPx || next.heightPx !== size.heightPx)
				return base;
			image = portraitImage(pic);
			cache.set(step.file, image);
		}
		frames.push({ image, ms: step.ms });
	}
	return frames;
}

export function portraitPlayer(frames: readonly { ms: number }[], redraw: () => void) {
	let index = 0,
		started = false,
		stopped = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	function advance() {
		timer = undefined;
		index = (index + 1) % frames.length;
		if (index) timer = setTimeout(advance, frames[index].ms);
		redraw();
	}
	return {
		get index() {
			return index;
		},
		show() {
			if (stopped || started || frames.length < 2) return;
			started = true;
			timer = setTimeout(advance, 1000);
		},
		click() {
			if (stopped || frames.length < 2) return false;
			if (!index) {
				started = true;
				clearTimeout(timer);
				advance();
			}
			return true;
		},
		stop() {
			stopped = true;
			clearTimeout(timer);
			index = 0;
		},
	};
}
