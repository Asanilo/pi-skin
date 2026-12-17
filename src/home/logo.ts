import type { Theme } from "@earendil-works/pi-coding-agent";
import type { TerminalColors } from "@earendil-works/pi-tui";
import { pixels } from "./scenery.ts";
import { artColors, blend } from "../theme/palette.ts";
import { prefs, type Preferences } from "../settings/preferences.ts";

const shapes = {
	classic: ["1110", "1010", "1101", "1001"],
	star: [
		"111110000200",
		"110011002220",
		"110011000200",
		"110011000000",
		"111110001100",
		"110000001100",
		"110000001100",
		"110000001110",
	],
	outline: [
		"11111111000111",
		"10000000100101",
		"10111110100111",
		"10100010100000",
		"10100010100111",
		"10111110100101",
		"10000000100101",
		"10111111000101",
		"10100000000101",
		"10100000000101",
		"11100000000111",
	],
	pi: [
		"001111111110",
		"011111111110",
		"110110011000",
		"000110011000",
		"000110011000",
		"000110011000",
		"001100011001",
		"011000001110",
	],
	prompt: [
		"0000001111000100000",
		"1000001100100000000",
		"0100001100101100000",
		"0010001111000100000",
		"0100001100000100000",
		"1000001100000100000",
		"0000001100001110111",
	],
};
const smallOutline = [
	"111111100011",
	"100000010011",
	"101110010000",
	"100000010011",
	"101111100010",
	"101000000010",
	"101000000010",
	"111000000011",
];
const smallPrompt = [
	"00001110010000",
	"10001001000000",
	"01001001010000",
	"00101110010000",
	"01001000010000",
	"10001000010000",
	"00001000010111",
];

export function pixelLogo(
	theme: Theme,
	color: Preferences["color"],
	frame: number,
	scale = 3,
	maxWidth = 32,
	terminal?: TerminalColors,
) {
	const style = prefs.logoStyle;
	const shape =
		style === "outline" && scale <= 2
			? smallOutline
			: style === "prompt" && maxWidth < 19
				? smallPrompt
				: shapes[style];
	const width = shape[0].length;
	const maxHeight = scale === 3 && style !== "classic" ? 16 : scale * 4;
	const factor = Math.max(1, Math.min(Math.floor(maxWidth / width), Math.floor(maxHeight / shape.length)));
	const { start, end, moon, text, shade } = artColors(theme, terminal, color);
	const last = width + shape.length - 2;
	const shades = Array.from({ length: last + 1 }, (_, i) => {
		const position = i / last;
		const tick = Math.round(position * 6);
		if (frame === tick) return text;
		const ink = blend(start, end, position);
		return frame >= 0 && tick > frame ? blend(ink, shade, 0.4) : ink;
	});
	return pixels(
		theme,
		shape.flatMap((row, y) =>
			Array(factor).fill(
				[...row].flatMap((cell, x) =>
					Array(factor).fill(
						cell === "0" ? undefined : cell === "2" ? (frame === 0 ? text : moon) : shades[x + y],
					),
				),
			),
		),
	);
}
// One short sweep; never keep a periodic timer alive in scrollback.
export function logoSweep(redraw: () => void) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let frame = -1;
	function stop() {
		clearTimeout(timer);
		timer = undefined;
		frame = -1;
	}
	function tick() {
		if (++frame > 6) stop();
		else timer = setTimeout(tick, 85);
		redraw();
	}
	return {
		get frame() {
			return frame;
		},
		play() {
			if (!timer) tick();
		},
		stop,
	};
}
