import assert from "node:assert/strict";
import { test } from "node:test";
import {
	getCapabilities,
	getCellDimensions,
	setCapabilities,
	setCellDimensions,
	visibleWidth,
} from "@earendil-works/pi-tui";
import { theme } from "./panel-harness.ts";
import { drawFox, stills } from "../src/home/fox/art.ts";
import { drawScarf, colors, H, W } from "../src/home/fox/sprites.ts";
import { foxMotion, greeting, idle, pet, rest } from "../src/home/fox/motion.ts";
import { foxRenderer, characterFox } from "../src/home/fox/render.ts";
import { landing, hitAt } from "../src/home/landing.ts";

test("pixel animation and its character fallback keep the same footprint and clicks", (t) => {
	const caps = getCapabilities(),
		cell = getCellDimensions();
	t.after(() => {
		setCapabilities(caps);
		setCellDimensions(cell);
	});
	setCellDimensions({ widthPx: 10, heightPx: 20 });
	const renderer = foxRenderer();
	let initial;
	for (const [images, graphics] of [
		["kitty", true],
		["kitty", false],
		[null, true],
		["iterm2", true],
	] as const) {
		setCapabilities({ ...caps, images });
		for (const pose of [rest, ...greeting, ...pet, ...idle]) {
			const art = renderer.render(theme, { pose, graphics }, 48, 24);
			assert.equal(art.image, graphics && images === "kitty");
			assert.equal(art.width, W);
			assert.equal(art.lines.length, H / 2);
			if (art.image) {
				assert.match(art.lines[0], /\x1b_Ga=T,f=100,.*C=1,c=48,r=19,i=\d+.*;iVBOR/);
				assert.ok(art.lines.slice(1).every((l) => !l));
			} else {
				assert.doesNotMatch(art.lines.join(""), /\x1b_G|1337;File=/);
				assert.ok(art.lines.every((l) => visibleWidth(l) === W));
			}
			assert.strictEqual(art, renderer.render(theme, { pose, graphics }, 48, 24));
			const { hits, lines } = landing(theme, {
				width: 114,
				height: 36,
				fresh: true,
				slots: ["Resume", "Skills", "Extensions", "Settings", "Exit"],
				color: "accent",
				signature: "Hi",
				frame: -1,
				art,
			});
			assert.ok(lines.every((l) => visibleWidth(l) <= 114));
			const spot = hits.find((h) => h.key === "art")!;
			assert.equal(hitAt(hits, spot.x + 12, spot.y + 15), "art");
			initial ??= hits;
			assert.deepEqual(hits, initial);
		}
		renderer.release();
	}
	for (const cols of [21, 24, 32, 40, 47]) {
		const art = renderer.render(theme, { pose: rest, graphics: false }, cols, 12);
		assert.ok(art.width <= cols && art.lines.length <= 12);
		assert.ok(art.lines.every((l) => visibleWidth(l) === art.width));
	}
});

test("the scarf fox keeps the original blink and its palette in every clip", () => {
	const blink = drawScarf(greeting[1]);
	const eye = colors.indexOf("392f49");
	assert.deepEqual(
		[...blink[17]].flatMap((k, x) => (k === eye ? [x] : [])),
		[11, 12, 23, 24],
	);
	for (const pose of [rest, ...greeting, ...pet, ...idle]) {
		const frame = drawScarf(pose);
		assert.equal(frame.length, 38);
		assert.ok(frame.every((row) => row.length === 48));
		assert.equal(frame[0][0], 0);
		assert.ok(frame.some((row) => row.includes(colors.indexOf("9571c7"))));
	}
});

test("static flower poses remain character-only at all thumbnail sizes", () => {
	const renderer = foxRenderer();
	for (const pose of stills) {
		const art = renderer.render(theme, { still: pose }, 48, 24);
		assert.equal(art.image, false);
		assert.equal(art.width, 46);
		assert.equal(art.lines.length, 21);
		for (const [width, rows] of [
			[16, 7],
			[28, 13],
			[46, 21],
		]) {
			const dots = drawFox(pose, width, rows * 2).flat();
			assert.ok(dots.includes("y") && dots.includes("k"), "flower centre and outlines survive resizing");
			assert.ok(dots.filter((dot) => dot === "e").length >= 3, "eyes and nose survive resizing");
			const lines = characterFox(theme, pose, width, rows);
			assert.equal(lines.length, rows);
			assert.ok(lines.every((l) => visibleWidth(l) === width));
		}
	}
});

test("a click takes priority, idle gestures pause and closing the home cancels every timer", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let calls = 0;
	const motion = foxMotion(() => calls++);
	motion.auto(true);
	motion.auto(true);
	t.mock.timers.tick(680);
	assert.equal(motion.pose, greeting[0]);
	motion.click();
	motion.click();
	assert.equal(motion.pose, pet[0]);
	assert.equal(calls, 2);
	for (const p of pet) t.mock.timers.tick(p.ms ?? 85);
	assert.equal(motion.pose, rest);
	t.mock.timers.tick(6400);
	assert.equal(motion.pose, idle[0]);
	motion.auto(false);
	const count = calls;
	t.mock.timers.tick(10000);
	assert.equal(calls, count);
	motion.click();
	motion.stop();
	t.mock.timers.tick(10000);
	assert.equal(calls, count + 1);
	assert.equal(motion.pose, rest);
});
