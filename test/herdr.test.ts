import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { attachWheel, isHerdrApp, wheelRepeats, watchHerdr } from "../src/integrations/herdr.ts";
import { theme } from "./panel-harness.ts";

test("only the app viewport coalesces exact vertical wheel triples, including bursts and reversals", () => {
	const app = { TERM_PROGRAM: "ghostty", HC_TERMINAL_ID: "t1" };
	assert.ok(isHerdrApp(app));
	assert.ok(!isHerdrApp({ ...app, HERDR_PANE_ID: "p1" }));
	assert.ok(!isHerdrApp({ ...app, TERM_PROGRAM: "kitty" }));
	assert.ok(!isHerdrApp({ TERM_PROGRAM: "ghostty" }));
	const ignore = wheelRepeats();
	const sgr = (n: number, x = 12) => "\x1b[<" + n + ";" + x + ";9M";
	const up = sgr(64);
	assert.deepEqual(
		Array.from({ length: 6 }, (_, i) => ignore(up, i)),
		[false, true, true, false, true, true],
	);
	for (const n of [65, 64, 72, 81]) {
		assert.equal(ignore(sgr(n), 6), false);
		assert.equal(ignore(sgr(n), 7), true);
	}
	assert.equal(ignore(sgr(81, 13), 8), false);
	assert.equal(ignore(sgr(81, 13), 60), false);
	for (const data of [sgr(0), sgr(32), sgr(66), "x", up + up, "\x1b[200~" + up + "\x1b[201~"]) {
		assert.ok(!ignore(data, 70) && !ignore(data, 71));
	}
});
test("wheel adapter rebinds once per renderer and restores the original listener order", () => {
	const initial = [() => {}, () => {}];
	const view = { handleViewportInput() {}, inputListeners: new Set(initial) };
	const first = view.inputListeners;
	const wheel = attachWheel(view);
	wheel.sync();
	assert.deepEqual([...first].slice(1), initial);
	view.inputListeners = new Set(initial);
	wheel.sync();
	assert.deepEqual([...first], initial);
	assert.equal(view.inputListeners.size, 3);
	wheel.dispose();
	assert.deepEqual([...view.inputListeners], initial);
});
test("Noctalia replaces indexed slate colors only in active layouts and ignores torn palettes", async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "pi-herdr-"));
	const old = process.env.HERDR_APP_HOME;
	process.env.HERDR_APP_HOME = dir;
	const write = (path: string, data: unknown) => writeFileSync(join(dir, path), JSON.stringify(data));
	mkdirSync(join(dir, "themes"));
	mkdirSync(join(dir, "layouts"));
	write("shared.json", { layout: "glass" });
	write("layouts/glass.json", { theme: "noctalia" });
	const data = { ansi: Array(16).fill("#123456"), foreground: "#ABCDEF", background: "#102030" };
	write("themes/noctalia.json", data);
	let current = theme,
		changes = 0;
	const watcher = watchHerdr(
		{
			get theme() {
				return current;
			},
			getTheme: () => theme,
			setTheme(value: typeof theme | string) {
				current = typeof value === "string" ? theme : value;
				changes++;
				return { success: true };
			},
		} as any,
		() => {},
	);
	t.after(() => {
		watcher.dispose();
		rmSync(dir, { recursive: true, force: true });
		if (old === undefined) delete process.env.HERDR_APP_HOME;
		else process.env.HERDR_APP_HOME = old;
	});
	await Promise.resolve();
	assert.equal(current.getFgAnsi("text"), "\x1b[38;2;171;205;239m");
	assert.equal(current.getFgAnsi("success"), "\x1b[38;2;18;52;86m");
	assert.equal(current.getBgAnsi("selectedBg"), theme.getBgAnsi("selectedBg"));
	watcher.refresh();
	write("themes/noctalia.json", { ...data, ansi: [] });
	watcher.refresh();
	assert.equal(changes, 1);
	data.ansi[2] = "#880022";
	write("themes/noctalia.json", data);
	watcher.refresh();
	assert.equal(current.getFgAnsi("success"), "\x1b[38;2;136;0;34m");
	write("layouts/glass.json", { theme: "graphite" });
	watcher.refresh();
	assert.equal(current, theme);
});
