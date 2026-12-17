import { type ExtensionContext, type Theme } from "@earendil-works/pi-coding-agent";
import {
	matchesKey,
	truncateToWidth,
	visibleWidth,
	type TuiMouseEvent,
	type TUI,
} from "@earendil-works/pi-tui";
import { catchOutside } from "../integrations/outside.ts";
import { prefs, overlays } from "../settings/preferences.ts";
import type { Hit } from "../home/landing.ts";

export const fit = (s: string, w: number) => {
	const part = truncateToWidth(s, Math.max(0, w));
	return part + " ".repeat(Math.max(0, w - visibleWidth(part)));
};
export function background(theme: Theme, line: string) {
	if (prefs.surface === "transparent") return line;
	const bg = theme.getBgAnsi("customMessageBg");
	return bg + line.replace(/\x1b\[(?:0|49)m/g, (s) => s + bg) + "\x1b[49m";
}
export function windowStart(pos: number, count: number, size: number) {
	return Math.max(0, Math.min(count - size, pos - Math.floor(size / 2)));
}
export class Panel {
	readonly hits: Hit[] = [];
	readonly lines: string[] = [];
	readonly inner: number;
	constructor(
		readonly theme: Theme,
		readonly width: number,
		readonly hover: string,
		readonly border: "border" | "borderMuted" = "border",
	) {
		this.inner = Math.max(1, width - 4);
	}
	get y() {
		return this.lines.length;
	}
	hot(s: string) {
		return this.theme.fg("accent", this.theme.bold(s));
	}
	dim(s: string) {
		return this.theme.fg("muted", s);
	}
	rule(edge: "top" | "bottom" | "mid" = "mid") {
		const [l, r] = edge === "top" ? "╭╮" : edge === "bottom" ? "╰╯" : "├┤";
		this.lines.push(
			this.theme.fg(this.border, l + background(this.theme, "─".repeat(Math.max(0, this.width - 2))) + r),
		);
	}
	hit(key: string, col: number, width: number) {
		if (col >= 0 && col + width <= this.inner)
			this.hits.push({ key, x: col + 2, y: this.y, width, height: 1 });
	}
	chip(key: string, label: string, col: number, selected = false) {
		this.hit(key, col, visibleWidth(label));
		// Preserve cell widths so hover and selection never move a target.
		const text = selected && key !== "apply" && label.startsWith(" ") ? "✓" + label.slice(1) : label;
		if (this.hover === key) return this.theme.fg("syntaxVariable", this.theme.bold(text));
		return selected ? this.hot(text) : text;
	}
	line(text = "", right = "") {
		const edge = this.theme.fg(this.border, "│");
		const tail = truncateToWidth(right, this.inner);
		const row = fit(text, this.inner - visibleWidth(tail)) + tail;
		this.lines.push(edge + background(this.theme, " " + row + " ") + edge);
	}
	header(name: string, back = false) {
		this.rule(this.lines.length ? "mid" : "top");
		const arrow = back ? this.chip("back", "‹  ", 0) : "";
		this.line(arrow + this.hot(name), this.chip("close", "  ", this.inner - 3));
		this.rule();
	}
	row(key: string, text: string, selected = false, tail = "", preview = "") {
		this.hit(key, 0, this.inner - visibleWidth(preview));
		const value = (selected ? "› " : "  ") + text;
		this.line(
			key === this.hover
				? this.theme.fg("syntaxVariable", this.theme.bold(value))
				: selected
					? this.hot(value)
					: value,
			this.dim(tail) + preview,
		);
	}
	finish(hint: string, action?: string) {
		this.rule();
		this.line(
			this.dim(hint),
			action ? this.chip("apply", action, this.inner - visibleWidth(action), true) : "",
		);
		this.rule("bottom");
	}
}
export type PanelDriver<T> = {
	render(width: number, height: number, hover: string): { lines: string[]; hits: Hit[] };
	click(key: string, end: (value?: T) => void): void;
	input(key: string, end: (value?: T) => void): void;
	scroll?(delta: number): void;
	dispose?(): void;
};
export function showPanel<T>(
	ctx: ExtensionContext,
	model: boolean,
	build: (tui: TUI, theme: Theme) => PanelDriver<T>,
	maxWidth?: () => number,
) {
	let clean: (() => void) | undefined,
		terminal: TUI["terminal"],
		cancel = () => {};
	return ctx.ui.custom<T | undefined>(
		(tui, theme, _, done) => {
			terminal = tui.terminal;
			const driver = build(tui, theme);
			overlays.add(driver);
			let hits: Hit[] = [],
				hover = "",
				pressed: string | undefined,
				closed = false;
			const end = (value?: T) => {
				if (!closed) {
					closed = true;
					overlays.delete(driver);
					done(value);
				}
			};
			cancel = () => end();
			const run = (fn: () => void) => {
				try {
					fn();
				} catch (e) {
					ctx.ui.notify(String(e), "error");
				}
				if (!closed) tui.requestRender();
			};
			return {
				capturesViewportInput: true,
				dispose() {
					driver.dispose?.();
					overlays.delete(driver);
					closed = true;
					clean?.();
				},
				invalidate() {
					hits = [];
					pressed = undefined;
					hover = "";
				},
				render(width) {
					const height = Math.max(1, terminal.rows - 7);
					const view = driver.render(width, height, hover);
					hits = view.hits;
					return view.lines.slice(0, height).map((l) => truncateToWidth(l, width, ""));
				},
				handleInput(key) {
					hover = "";
					if (matchesKey(key, "ctrl+c")) return end();
					run(() => driver.input(key, end));
				},
				handleMouse(e: TuiMouseEvent) {
					const target =
						hits.find((h) => e.x >= h.x && e.x < h.x + h.width && e.y >= h.y && e.y < h.y + h.height)?.key ??
						"";
					if (e.type === "move") {
						const changed = hover !== target;
						hover = target;
						return { handled: true, render: changed };
					}
					if (e.type === "wheel") run(() => driver.scroll?.(Math.sign(e.wheelDelta ?? 0)));
					if (e.button === "left" && !e.shift && !e.ctrl && !e.alt) {
						if (e.type === "press") pressed = target;
						if (e.type === "click" && pressed === target) {
							hover = "";
							pressed = undefined;
							if (target === "close" || target === "outside") end();
							else if (target) run(() => driver.click(target, end));
						}
					}
					return { handled: true, render: true };
				},
			};
		},
		{
			overlay: true,
			overlayOptions: {
				get width() {
					return Math.max(1, Math.min(terminal.columns - 2, maxWidth?.() ?? (model ? 70 : 122)));
				},
				anchor: model ? "bottom-left" : "center",
				margin: { left: 1, right: 1, top: 1, bottom: 6 },
			},
			onHandle(handle) {
				clean = catchOutside(handle, cancel, terminal);
			},
		},
	);
}
