import { readFileSync, watch, type FSWatcher } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Theme, type ExtensionContext, type ThemeColor, type ThemeBg } from "@earendil-works/pi-coding-agent";
import { colorToHex, rgbColor, type TerminalColors } from "@earendil-works/pi-tui";

export function isHerdrApp(env = process.env) {
	return !!env.HC_TERMINAL_ID && !env.HERDR_PANE_ID && env.TERM_PROGRAM === "ghostty";
}

// Ghostty in Herdr App emits three identical SGR reports per notch. Forward
// the first immediately, including on reversal. Six batched reports = two notches.
export function wheelRepeats() {
	let last = "",
		until = 0,
		left = 0;
	return (data: string, now: number) => {
		if (left && data === last && now <= until) {
			left--;
			return true;
		}
		left = 0;
		const m = /^\x1b\[<(\d+);\d+;\d+M$/.exec(data);
		if (m && (Number(m[1]) & ~(1 | 4 | 8 | 16)) === 64) {
			last = data;
			left = 2;
			until = now + 10;
		}
		return false;
	};
}

// Pi 1.10 consumes wheel reports before the public extension listeners.
// Prepend a filter to this viewport's existing set; the TUI itself is a
// forwarding proxy, so replacing methods on it would break /reload.
export function attachWheel(tui: object) {
	const view = tui as { inputListeners?: Set<unknown>; handleViewportInput?: unknown };
	let current: Set<unknown> | undefined;
	let repeated = wheelRepeats();
	const filter = (data: string) => (repeated(data, performance.now()) ? { consume: true } : undefined);
	function sync() {
		const set = typeof view.handleViewportInput === "function" ? view.inputListeners : undefined;
		if (set === current) return;
		current?.delete(filter);
		current = undefined;
		if (!(set instanceof Set)) return;
		repeated = wheelRepeats();
		const existing = [...set];
		set.clear();
		set.add(filter);
		for (const listener of existing) set.add(listener);
		current = set;
	}
	sync();
	return {
		sync,
		dispose() {
			current?.delete(filter);
			current = undefined;
		},
	};
}

function read(path: string) {
	return JSON.parse(readFileSync(path, "utf8"));
}
function rgb(value: unknown) {
	if (typeof value !== "string" || !/^#[a-f\d]{6}$/i.test(value)) throw new Error("Invalid terminal color");
	const n = parseInt(value.slice(1), 16);
	return { r: n >> 16, g: (n >> 8) & 255, b: n & 255 };
}
export function readHerdrColors(dir: string): TerminalColors | undefined {
	const layout = read(join(dir, "shared.json")).layout;
	if (typeof layout !== "string" || !/^[-\w]+$/.test(layout)) return;
	if (read(join(dir, "layouts", layout + ".json")).theme !== "noctalia") return;
	const { foreground, background, ansi } = read(join(dir, "themes", "noctalia.json"));
	if (!Array.isArray(ansi) || ansi.length !== 16) throw new Error("Incomplete terminal palette");
	return { foreground: rgb(foreground), background: rgb(background), palette: ansi.map(rgb) };
}

// Use the registered, unmodified slate as the source on every update. Resolve
// only terminal-dependent inks and leave the custom panel colors intact.
export function slateTheme(base: Theme, colors: TerminalColors) {
	const fg = {} as Record<ThemeColor, string>,
		bg = {} as Record<ThemeBg, string>;
	const hex = (c: { r: number; g: number; b: number }) => colorToHex(rgbColor(c.r, c.g, c.b));
	for (const [token, ink] of Object.entries(base.colors)) {
		const isBg = token.endsWith("Bg");
		const ansi = isBg ? base.getBgAnsi(token as ThemeBg) : base.getFgAnsi(token as ThemeColor);
		const rgb =
			ansi === "\x1b[39m"
				? colors.foreground
				: ansi === "\x1b[49m"
					? colors.background
					: ink.kind === "indexed"
						? colors.palette?.[ink.index]
						: undefined;
		const value = rgb ? hex(rgb) : colorToHex(ink);
		if (isBg) bg[token as ThemeBg] = value;
		else fg[token as ThemeColor] = value;
	}
	return new Theme(fg, bg, base.getColorMode(), { name: base.name, appearance: base.appearance });
}

export function watchHerdr(ui: ExtensionContext["ui"], publish: (colors?: TerminalColors) => void) {
	const dir =
		process.env.HERDR_APP_HOME ||
		join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "herdr-app");
	let timer: ReturnType<typeof setTimeout> | undefined,
		last = "",
		active = true;
	let applied: Theme | undefined, colors: TerminalColors | undefined;
	const watchers: FSWatcher[] = [];
	function sync() {
		if (!active || ui.theme.name !== "pi-slate" || applied?.colors === ui.theme.colors) return;
		const base = ui.getTheme("pi-slate");
		if (!base || !colors) return;
		const next = slateTheme(base, colors);
		applied = next;
		if (!ui.setTheme(next).success) applied = undefined;
	}
	function refresh() {
		if (!active) return;
		try {
			const next = readHerdrColors(dir);
			const key = JSON.stringify(next ?? null);
			if (last !== key) {
				last = key;
				colors = next;
				const restore = applied && ui.theme.colors === applied.colors;
				applied = undefined;
				if (!colors && restore) ui.setTheme("pi-slate");
				publish(colors);
			}
			sync();
		} catch {
			// Ignore partial writes. Keep the last complete palette until the next event.
		}
	}
	for (const [folder, file] of [
		["", "shared.json"],
		["layouts", null],
		["themes", "noctalia.json"],
	] as const) {
		try {
			const watcher = watch(join(dir, folder), { persistent: false }, (_, name) => {
				if (name && file && name !== file) return;
				clearTimeout(timer);
				timer = setTimeout(refresh, 100);
			});
			watcher.on("error", () => watcher.close());
			watchers.push(watcher);
		} catch {
			/* Optional Herdr configuration. */
		}
	}
	queueMicrotask(refresh);
	return {
		sync,
		refresh,
		dispose() {
			active = false;
			clearTimeout(timer);
			for (const watcher of watchers) watcher.close();
		},
	};
}
