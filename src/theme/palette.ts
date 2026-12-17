import { watchHerdr } from "../integrations/herdr.ts";
import { existsSync, watch, type FSWatcher } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Theme, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	indexedColor,
	mixColors,
	parseColor,
	rgbColor,
	type Color,
	type TerminalColors,
	type TUI,
} from "@earendil-works/pi-tui";
import { prefs, type Preferences } from "../settings/preferences.ts";

const reported = new WeakMap<TUI, TerminalColors>();
export const paletteFor = (tui: TUI) => reported.get(tui);

// Pi owns OSC parsing. Query on attachment and explicit changes, never during render.
export function watchPalette(tui: TUI, herdrUI?: ExtensionContext["ui"]) {
	let override = false;
	let active = true,
		serial = 0,
		pending = false;
	function refresh() {
		if (override || !active || pending || !tui.queryTerminalColors) return;
		const id = ++serial;
		pending = true;
		function update(result: TerminalColors) {
			if (override || !active || serial !== id || !result.palette) return;
			if (JSON.stringify(result) === JSON.stringify(reported.get(tui))) return;
			reported.set(tui, result);
			tui.requestRender();
		}
		void tui
			.queryTerminalColors({ timeoutMs: 180, onLateReply: update })
			.then(update, () => {})
			.finally(() => {
				pending = false;
			});
	}
	// Changing wallpapers need not change the light/dark scheme. Noctalia writes
	// Kitty's palette even then. Only use the file as a signal: ask the actual
	// terminal for its colors, since a multiplexer may have a different palette.
	let watcher: FSWatcher | undefined, timer: ReturnType<typeof setTimeout> | undefined;
	const directory = join(
		process.env.KITTY_CONFIG_DIRECTORY ||
			join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "kitty"),
		"themes",
	);
	if (!herdrUI && existsSync(join(directory, "noctalia.conf"))) {
		try {
			watcher = watch(directory, { persistent: false }, (_, name) => {
				if (name && name !== "noctalia.conf") return;
				clearTimeout(timer);
				timer = setTimeout(refresh, 350);
			});
			watcher.on("error", () => watcher?.close());
		} catch {
			/* Screen notifications and manual refresh still work. */
		}
	}
	const herdr = herdrUI
		? watchHerdr(herdrUI, (colors) => {
				override = !!colors;
				if (colors) reported.set(tui, colors);
				else {
					reported.delete(tui);
					refresh();
				}
				tui.requestRender();
			})
		: undefined;
	const unsubscribe = tui.onTerminalColorSchemeChange?.(refresh);
	refresh();
	return {
		refresh() {
			herdr?.refresh();
			refresh();
		},
		invalidate() {
			if (herdr) queueMicrotask(herdr.sync);
		},
		dispose() {
			active = false;
			herdr?.dispose();
			clearTimeout(timer);
			watcher?.close();
			unsubscribe?.();
		},
	};
}

// Preserve ANSI indexes when RGB values aren't known. mixColors alone uses
// the standard 16 colors, which can differ entirely from a wallpaper palette.
export function blend(a: Color, b: Color, amount: number) {
	if ((a.kind === "indexed" && a.index < 16) || (b.kind === "indexed" && b.index < 16))
		return amount < 0.5 ? a : b;
	return mixColors(a, b, amount, "srgb");
}

export function artColors(
	theme: Theme,
	terminal?: TerminalColors,
	color: Preferences["color"] = prefs.color,
) {
	const c = theme.colors;
	const from = (ink: Color) => {
		const rgb = ink.kind === "indexed" && terminal?.palette?.[ink.index];
		return rgb ? rgbColor(rgb.r, rgb.g, rgb.b) : ink;
	};
	const slot = (i: number) => from(indexedColor(i));
	const select = (ink: Color, i: number) => (prefs.paletteMode === "terminal" ? slot(i) : from(ink));
	const text = prefs.paletteMode === "terminal" ? slot(15) : from(c.text);
	const shade = prefs.paletteMode === "terminal" ? slot(0) : from(c.toolPendingBg);
	const custom = prefs.paletteMode === "custom";
	const start = custom ? parseColor(prefs.gradientStart) : select(c.border, 4);
	const end = custom
		? parseColor(prefs.gradientEnd)
		: select(c[color], color === "warning" ? 3 : color === "success" ? 2 : 5);
	const water = custom ? end : select(c.syntaxVariable, 6);
	const moon = custom ? blend(end, text, 0.45) : select(c.warning, 3);
	// Noctalia maps the active window border to ANSI 2. Use a single hue
	// for the default mark, independent of the landscape and menu colors.
	const terminalAccent = prefs.paletteMode === "terminal" && color === "accent";
	const primary = slot(2);
	const indexed = start.kind === "indexed" || end.kind === "indexed";
	return {
		moon: indexed ? moon : blend(moon, text, 0.5),
		snow: text,
		water: indexed ? water : blend(water, text, 0.28),
		far: indexed ? end : blend(blend(start, end, 0.55), text, 0.34),
		near: indexed ? start : blend(start, shade, 0.14),
		pine: indexed ? slot(8) : blend(start, shade, 0.48),
		text,
		shade,
		start: terminalAccent
			? blend(primary, shade, 0.24)
			: custom || indexed
				? start
				: blend(start, text, 0.15),
		end: terminalAccent
			? primary.kind === "indexed"
				? slot(10)
				: blend(primary, text, 0.48)
			: custom || indexed
				? end
				: blend(end, text, 0.38),
	};
}
