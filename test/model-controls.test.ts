import { test } from "node:test";
import assert from "node:assert/strict";
import { modelControls, modelMouse, modelRegions } from "../open-tui/extensions/open-tui/model-controls.ts";

test("footer matches visible cells only, including CJK, off and clipping", () => {
	const parts = ["M", "\x1b[33m供应商\x1b[39m", "模型A", "~ off"];
	const line = "╰─ " + parts.join(" · ") + " ─ [Copy] ─╯";
	const regions = modelRegions(line, parts, true);
	assert.deepEqual(regions, [
		{ action: "provider", start: 7, end: 13 },
		{ action: "model", start: 16, end: 21 },
		{ action: "effort", start: 24, end: 29 },
	]);
	assert.deepEqual(modelRegions(line.split("型")[0] + "...", parts, true), regions.slice(0, 1));
	const clicks: string[] = [];
	for (const x of [6, 7, 13, 16, 21, 27, 32]) {
		modelMouse({ x, type: "click", button: "left" } as any, regions, (action) => clicks.push(action));
	}
	assert.deepEqual(clicks, ["provider", "model", "effort"]);
});

import { harness } from "./panel-harness.ts";
test("provider, model and effort changes are staged and cancel-safe", async () => {
	const h = harness();
	const model = {
		id: "test",
		name: "Example",
		provider: "demo",
		reasoning: true,
		thinkingLevelMap: { minimal: null },
	};
	const ctx = {
		model,
		sessionManager: { getSessionId: () => "sid" },
		scopedModels: [{ model }, { model: { ...model, provider: "other", name: "Second" } }],
		isIdle: () => true,
		ui: { ...h.ui, notify: assert.fail },
	};
	const calls: string[] = [];
	const control = modelControls(
		{
			getThinkingLevel: () => "high",
			setThinkingLevel: (l: string) => calls.push(l),
			setModel: async (m: typeof model) => {
				calls.push(m.provider);
				ctx.model = m;
				return true;
			},
		} as any,
		ctx as any,
		() => {},
	);
	let task = control("effort");
	assert.doesNotMatch(h.lines().join(" "), /minimal|xhigh|max/);
	h.key("\r");
	await task;
	assert.deepEqual(calls, []);
	task = control("provider");
	h.click("other");
	h.click("low");
	h.key("\x1b");
	await task;
	assert.deepEqual(calls, []);
	task = control("model");
	h.click("other");
	h.click("low");
	h.key("\r");
	await task;
	assert.deepEqual(calls, ["other", "low"]);
	task = control("model");
	h.key("z");
	h.key("\r");
	h.key("\x1b");
	await task;
	assert.equal(calls.length, 2);
});

import { modelFields } from "../open-tui/extensions/open-tui/footer.ts";
import { theme } from "./panel-harness.ts";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
test("model fields and hover have no background or reverse video, and keep the same targets", () => {
	const meta = { provider: "ExampleAI", model: "Sample V4.1 Compact", effort: "high" };
	const fields = (hover?: "model" | "provider" | "effort") =>
		modelFields(theme, meta, { model: "M", thinking: "T" }, hover);
	const base = fields();
	for (const hover of [undefined, "model", "provider", "effort"] as const) {
		const { modelParts, modelBlock } = fields(hover);
		assert.equal(stripTerminalSequences(modelBlock), "M · ExampleAI · Sample V4.1 Compact · T high");
		assert.doesNotMatch(modelBlock, /\x1b\[(?:48;|4[0-7]m|10[0-7]m|7m)/);
		assert.deepEqual(
			modelRegions(modelBlock, modelParts, true),
			modelRegions(base.modelBlock, base.modelParts, true),
		);
	}
});
