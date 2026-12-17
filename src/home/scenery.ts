import { artColors } from "../theme/palette.ts";
import { prefs } from "../settings/preferences.ts";
import { type TerminalColors, type Color } from "@earendil-works/pi-tui";
import type { Theme } from "@earendil-works/pi-coding-agent";

// Two vertical pixels per cell. Leave the sky transparent over the terminal wallpaper.
export function pixels(theme: Theme, grid: (Color | undefined)[][]) {
	const lines: string[] = [];
	for (let y = 0; y < grid.length; y += 2) {
		let line = "";
		for (let x = 0; x < grid[y].length;) {
			const top = grid[y][x],
				bottom = grid[y + 1]?.[x];
			let end = x + 1;
			while (end < grid[y].length && grid[y][end] === top && grid[y + 1]?.[end] === bottom) end++;
			const ink = (top === bottom ? (top ? "█" : " ") : top ? "▀" : "▄").repeat(end - x);
			line +=
				top || bottom
					? theme.style(ink, { fg: top ?? bottom, bg: top && top !== bottom ? bottom : undefined })
					: ink;
			x = end;
		}
		lines.push(line);
	}
	return lines;
}

export function sceneCache() {
	let last: unknown[] = [],
		lines: string[] = [];
	return (theme: Theme, compact: boolean, terminal?: TerminalColors) => {
		const key = [
			theme.colors,
			compact,
			terminal,
			prefs.paletteMode,
			prefs.gradientStart,
			prefs.gradientEnd,
			prefs.color,
		];
		if (key.some((v, i) => last[i] !== v)) {
			lines = moonLake(theme, compact, terminal);
			last = key;
		}
		return lines;
	};
}

export function moonLake(theme: Theme, compact = false, terminal?: TerminalColors) {
	const { snow, moon, far, near, pine, water } = artColors(theme, terminal);
	const grid = Array.from({ length: 32 }, () => Array<Color | undefined>(36));
	const put = (x: number, y: number, color: Color) => {
		grid[y][x] = color;
	};
	for (let y = 0; y < 14; y++) {
		for (let x = 0; x < 36; x++) {
			if (Math.hypot(x - 17, y - 5) < 5.2 && Math.hypot(x - 19.5, y - 3) > 4.8) put(x, y, moon);
		}
	}
	for (const [x, y] of [
		[4, 9],
		[7, 3],
		[11, 10],
		[24, 2],
		[31, 7],
		[28, 12],
		[22, 5],
		[10, 11],
	])
		put(x, y, snow);
	for (const [x, y] of [
		[9, 6],
		[27, 5],
	]) {
		for (let n = -1; n <= 1; n++) {
			put(x + n, y, moon);
			put(x, y + n, moon);
		}
	}
	for (let x = 1; x < 35; x++) {
		const ridge = Math.min(13 + Math.abs(x - 11), 11 + Math.abs(x - 23), 15 + Math.abs(x - 29));
		for (let y = ridge; y <= 21; y++) {
			const slope = x < 16 ? x - 11 : x - 23;
			const cap = y < 17 && y - ridge < (slope < 0 ? 3 : 1) && x % 5 !== 0;
			put(x, y, cap ? snow : slope < 0 ? far : near);
		}
	}
	// Horizontal ripples and the broken reflection of the moon.
	for (const [y, x, end] of [
		[22, 3, 32],
		[23, 5, 31],
		[24, 7, 28],
		[25, 9, 26],
		[26, 10, 24],
		[27, 12, 23],
	]) {
		for (let i = x; i <= end; i++) put(i, y, pine);
	}
	for (const [y, x, length] of [
		[23, 7, 5],
		[23, 23, 6],
		[24, 4, 3],
		[25, 20, 5],
		[26, 8, 5],
		[27, 23, 4],
		[28, 12, 4],
		[29, 19, 3],
	]) {
		for (let i = 0; i < length; i++) put(x + i, y, water);
	}
	for (const [y, x, length] of [
		[22, 14, 7],
		[24, 16, 4],
		[26, 15, 4],
		[28, 17, 3],
		[30, 16, 2],
	]) {
		for (let i = 0; i < length; i++) put(x + i, y, moon);
	}
	for (const [x, h] of [
		[4, 12],
		[9, 8],
		[1, 6],
		[12, 4],
		[25, 5],
		[28, 8],
		[32, 13],
	]) {
		for (let j = 0; j <= h; j++) {
			const radius = [0, 0, 1, 0, 1, 2, 1, 2, 3, 1, 2, 3, 4, 0][Math.round((j * 13) / h)];
			for (let i = -radius; i <= radius; i++) {
				if (x + i >= 0 && x + i < 36) put(x + i, 22 - h + j, pine);
			}
		}
	}
	if (compact) {
		return pixels(
			theme,
			grid.filter((_, y) => y % 2 === 0).map((row) => Array.from(row).filter((_, x) => x % 2 === 0)),
		);
	}
	return pixels(theme, grid);
}
