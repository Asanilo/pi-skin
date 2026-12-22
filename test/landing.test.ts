import assert from "node:assert/strict";
import { test } from "node:test";
import { loadThemeFromPath } from "../node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js";
import { stripTerminalSequences, visibleWidth } from "@earendil-works/pi-tui";
import { landing, hitAt } from "../src/home/landing.ts";
import { moonLake } from "../src/home/scenery.ts";

const theme = loadThemeFromPath("themes/pi-slate.json", "truecolor");
const slots = ["Resume", "Skills", "Extensions", "Settings", "Exit"];
const base = { slots, signature: "风吹过山谷", fresh: true, frame: -1, color: "accent" as const };
const scene = { width: 36, image: false, lines: moonLake(theme) };

test("landing balances the artwork and spaced menu above the editor", () => {
	const {lines, hits} = landing(theme, {...base, width:112, height:36, art:scene});
	assert.equal(lines.findIndex(l => l.trim().length > 0), 5);
	const entries = hits.filter(h => slots.includes(h.key));
	assert.deepEqual(entries.map(e => e.y), [13,15,17,19,21]);
	for (const hit of entries) {
		const plain = stripTerminalSequences(lines[hit.y]);
		assert.equal(visibleWidth(plain.slice(0, plain.indexOf(hit.key))), hit.x + 3);
		assert.equal(hitAt(hits,hit.x,hit.y),hit.key);
		assert.equal(hitAt(hits,hit.x,hit.y+1),undefined);
	}
	const signature = hits.find(h => h.key === "motto")!;
	assert.equal(signature.x + signature.width / 2, 46);
	assert.equal(hitAt(hits, signature.x, signature.y), "motto");
});

test("Kitty portrait keeps all rows and controls aligned even with a tall image", () => {
	const art = {width:24, image:true, lines:Array<string>(16).fill("")};
	const {lines, hits} = landing(theme, {...base, width:96,height:36,art});
	const portrait = hits.find(h => h.key === "art")!;
	assert.equal(hitAt(hits,portrait.x,portrait.y+15),"art");
	assert.equal(hitAt(hits,portrait.x-1,portrait.y),undefined);
	assert.ok(visibleWidth(lines[hits.find(h => h.key === "Settings")!.y]) <= 96);
	assert.equal(hits.find(h => h.key === "Resume")!.x - portrait.x,29);
});

test("small panes fit all five actions and do not overflow", () => {
	for (const [width,height] of [[12,14],[22,18],[39,26],[56,27],[57,24],[57,28],[78,32],[120,44]]) {
		const view = landing(theme,{...base,width,height,art:width>=57 ? scene : undefined});
		assert.ok(view.lines.every(l => visibleWidth(l)<=width));
		assert.equal(view.hits.filter(h=>slots.includes(h.key)).length,5);
		assert.ok(view.lines.length <= height-5);
	}
});
