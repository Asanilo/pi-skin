import { test } from "node:test";
import assert from "node:assert/strict";
import { portraitPlayer, portraitFrames } from "../src/home/portrait.ts";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("one greeting, ordered return frames, no overlapping clicks or late redraw", t => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const seen: number[] = [];
	const p = portraitPlayer([0, 100, 500, 100].map(ms => ({ ms })), () => seen.push(p.index));
	p.show();
	p.show();
	for (const ms of [1000, 100, 500, 100, 2000]) t.mock.timers.tick(ms);
	assert.deepEqual(seen, [1, 2, 3, 0]);
	p.click();
	p.click();
	t.mock.timers.tick(100);
	p.stop();
	t.mock.timers.tick(3000);
	assert.equal(p.index, 0);
	assert.deepEqual(seen, [1, 2, 3, 0, 1, 2]);
});

test("early click replaces greeting; static art never schedules playback", t => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let calls = 0;
	for (const count of [1, 2]) {
		const p = portraitPlayer(Array(count).fill({ ms: 100 }), () => calls++);
		p.show();
		assert.equal(p.click(), count === 2);
		t.mock.timers.tick(100);
		t.mock.timers.tick(1000);
	}
	assert.equal(calls, 2);
});

test("reuse PNGs and fall back to idle for an incomplete clip", t => {
	const dir = mkdtempSync(join(tmpdir(), "pi-frames-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const file = join(dir, "pose.png");
	const idle = { mimeType: "image/png", data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" };
	writeFileSync(file, Buffer.from(idle.data, "base64"));
	const clip = [{ file, ms: 100 }, { file, ms: 300 }];
	const frames = portraitFrames(idle, clip);
	assert.equal(frames.length, 3);
	assert.equal(frames[1].image, frames[2].image);
	assert.equal(portraitFrames(idle, [...clip, { file: file + ".missing", ms: 100 }]).length, 1);
});
