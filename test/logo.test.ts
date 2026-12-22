import { test } from "node:test";
import assert from "node:assert/strict";
import { stripTerminalSequences, visibleWidth } from "@earendil-works/pi-tui";
import { theme } from "./panel-harness.ts";
import { homeNav, logoStyles, prefs } from "../src/settings/preferences.ts";
import { pixelLogo } from "../src/home/logo.ts";
import { landing, hitAt } from "../src/home/landing.ts";
import { moonLake, sceneCache } from "../src/home/scenery.ts";
import { paletteFor, watchPalette } from "../src/theme/palette.ts";

const palette = (brighter: number) => ({
	palette: Array.from({ length: 16 }, (_, i) => ({ r: 13 * i, g: brighter, b: 255 - 9 * i })),
});
test("each logo fits full and compact layouts at all sweep positions", (t) => {
	const saved = { ...prefs };
	t.after(() => Object.assign(prefs, saved));
	const art = { image: false, width: 36, lines: moonLake(theme) };
	const shapes = new Set<string>();
	for (const style of logoStyles) {
		prefs.logoStyle = style;
		const normal = pixelLogo(theme, "accent", -1);
		shapes.add(stripTerminalSequences(normal.join("\n")));
		for (let frame = -1; frame <= 6; frame++) {
			const mini = pixelLogo(theme, "accent", frame, 2, 14);
			assert.ok(mini.length <= 4 && mini.every((line) => visibleWidth(line) <= 14));
			assert.deepEqual(pixelLogo(theme, "accent", frame).map(visibleWidth), normal.map(visibleWidth));
		}
		for (const [width, height] of [
			[12, 14],
			[18, 18],
			[36, 24],
			[57, 24],
			[66, 26],
			[96, 36],
			[128, 42],
		]) {
			const view = landing(theme, {
				width,
				height,
				fresh: true,
				frame: -1,
				color: "accent",
				art: width >= 57 ? art : undefined,
				slots: ["Resume", "Skills", "Extensions", "Settings", "Exit"],
				signature: "Pi",
			});
			assert.ok(view.lines.every((l) => visibleWidth(l) <= width));
			assert.ok(view.lines.length <= height - 5);
			for (const h of view.hits) {
				assert.ok(h.x >= 0 && h.x + h.width <= width);
				assert.equal(hitAt(view.hits, h.x, h.y), h.key);
			}
		}
	}
	assert.equal(shapes.size, 5);
});

test("terminal colors track real ANSI slots and fall back to unconverted indexes", (t) => {
	const saved = { ...prefs };
	t.after(() => Object.assign(prefs, saved));
	Object.assign(prefs, { paletteMode: "terminal", logoStyle: "classic" });
	const scene = sceneCache(),
		a = palette(10),
		b = palette(180);
	assert.notDeepEqual(scene(theme, false, a), scene(theme, false, b));
	assert.notDeepEqual(pixelLogo(theme, "accent", -1, 3, 32, a), pixelLogo(theme, "accent", -1, 3, 32, b));
	assert.match(moonLake(theme).join(""), /38;5;3m/);
	assert.doesNotMatch(pixelLogo(theme, "accent", -1).join(""), /38;2;/);
	prefs.paletteMode = "theme";
	assert.notDeepEqual(scene(theme, false, a), scene(theme, false, b));
	Object.assign(prefs, { paletteMode: "custom", gradientStart: "#123456", gradientEnd: "#ABCDEF" });
	const logo = pixelLogo(theme, "accent", -1, 3, 32, a);
	assert.deepEqual(logo, pixelLogo(theme, "accent", -1, 3, 32, b));
	assert.match(logo.join(""), /38;2;18;52;86m/);
	assert.match(logo.join(""), /38;2;171;205;239m/);
	const original = scene(theme, false, a);
	prefs.gradientStart = "#FA360A";
	assert.notDeepEqual(scene(theme, false, a), original);
});
test("palette refresh supports terminal notifications and releases its listener", async () => {
	let listener: (() => void) | undefined,
		value = palette(13),
		rendered = 0;
	const tui = {
		onTerminalColorSchemeChange(f: () => void) {
			listener = f;
			return () => {
				listener = undefined;
			};
		},
		queryTerminalColors: async () => value,
		requestRender() {
			rendered++;
		},
	} as any;
	const watcher = watchPalette(tui);
	try {
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(paletteFor(tui), value);
		value = palette(220);
		listener?.();
		await new Promise((r) => setImmediate(r));
		assert.deepEqual(paletteFor(tui), value);
		assert.equal(rendered, 2);
	} finally {
		watcher.dispose();
	}
	assert.equal(listener, undefined);
});

test("default terminal logo follows the window accent rather than the magenta slot", (t) => {
	const saved = { ...prefs };
	t.after(() => Object.assign(prefs, saved));
	Object.assign(prefs, { paletteMode: "terminal", logoStyle: "classic" });
	const a = palette(55);
	const render = () => pixelLogo(theme, "accent", -1, 4, 32, a);
	const before = render();
	a.palette[4] = a.palette[5] = { r: 255, g: 0, b: 255 };
	assert.deepEqual(render(), before);
	a.palette[2] = { r: 55, g: 200, b: 211 };
	assert.notDeepEqual(render(), before);
});
test("portrait offsets move its hit area without covering the menu or input", () => {
	for (const [width, height] of [
		[44, 24],
		[71, 32],
		[188, 46],
	]) {
		const lines = Array<string>(Math.min(24, height - 11)).fill("");
		const show = (x: number, y: number) =>
			landing(theme, {
				width,
				height,
				fresh: true,
				slots: ["Resume", "Skills", "Extensions", "Settings", "Exit"],
				color: "accent",
				frame: -1,
				signature: "Ready when you are.",
				art: { width: Math.min(width - 21, 36), image: true, lines, offset: { x, y } },
			});
		const base = show(0, 0);
		for (const [x, y] of [
			[-40, -16],
			[40, 16],
			[-2, 2],
		]) {
			const v = show(x, y),
				art = v.hits.find((h) => h.key === "art")!;
			assert.ok(art.x >= 0 && art.y >= 0);
			assert.ok(v.lines.length <= height - 7);
			assert.equal(hitAt(v.hits, art.x, art.y), "art");
			for (const key of ["Settings", "logo"]) {
				const h = v.hits.find((h) => h.key === key)!;
				assert.deepEqual(
					h,
					base.hits.find((h) => h.key === key),
				);
				assert.ok(art.x + art.width <= h.x);
			}
		}
	}
});

test("custom logo and shortcut hits follow visible positions, compress on resize then recover", () => {
	const slots = ["Resume", "Skills", "Extensions", "Settings", "Exit"];
	const nav = homeNav({ logoX: 4, menuX: 7, logoY: 1, gaps: [4, 0, 2, 3] });
	const show = (width: number, height: number) =>
		landing(theme, {
			width,
			height,
			slots,
			nav,
			art: { width: 26, image: false, lines: Array(12).fill(" ".repeat(26)), interactive: true },
			frame: -1,
			signature: "Hello",
			color: "accent",
			fresh: true,
		});
	const wide = show(140, 46);
	assert.deepEqual(wide.nav, nav);
	const logo = wide.hits.find((h) => h.key === "logo")!;
	let next = logo.y + logo.height;
	for (const [i, key] of slots.entries()) {
		const h = wide.hits.find((h) => h.key === key)!;
		assert.equal(h.y, next + nav.gaps[i]);
		assert.equal(hitAt(wide.hits, h.x, h.y), key);
		assert.ok(stripTerminalSequences(wide.lines[h.y]).indexOf(key) > h.x);
		if (nav.gaps[i]) assert.equal(hitAt(wide.hits, h.x, h.y - 1), undefined);
		next = h.y + 1;
	}
	for (const [w, h] of [
		[40, 22],
		[50, 24],
		[92, 29],
		[120, 36],
	]) {
		const v = show(w, h);
		assert.ok(v.lines.length <= h - 7);
		assert.ok(v.lines.every((l) => visibleWidth(l) <= w));
		for (const hit of v.hits) {
			assert.ok(hit.x >= 0 && hit.x + hit.width <= w);
			assert.equal(hitAt(v.hits, hit.x, hit.y), hit.key);
		}
	}
	assert.deepEqual(show(140, 46).nav, wide.nav);
	assert.deepEqual(homeNav({ logoX: NaN, gaps: [-1, 90, NaN, 0] }).gaps, [0, 8, 1, 0, 1]);
});
