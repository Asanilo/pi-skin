import assert from "node:assert/strict";
import { test } from "node:test";
import { baselines, checkUpstream } from "../scripts/upstream.mjs";

test("all three imports have a version and accept both npm output formats", async () => {
	const inputs = baselines();
	assert.deepEqual(Object.keys(inputs).sort(), ["pi-better-render", "pi-open-tui", "pi-tidy"]);
	for (const [name, base] of Object.entries(inputs)) {
		for (const data of [base, [base]]) {
			const result = await checkUpstream(
				name,
				base,
				async (args) => {
					assert.deepEqual(args, ["view", name + "@latest", "version", "--json"]);
					return JSON.stringify(data);
				},
				true,
			);
			assert.equal(result.status, "一致");
			assert.equal(result.files, undefined);
		}
	}
});
test("diff compares two pinned npm releases and never reads a local package", async () => {
	const result = await checkUpstream(
		"pi-open-tui",
		"0.4.9",
		async (args) => {
			if (args[0] === "view") return '["0.4.10"]';
			assert.deepEqual(args, [
				"diff",
				"--diff=pi-open-tui@0.4.9",
				"--diff=pi-open-tui@0.4.10",
				"--diff-name-only",
			]);
			return "src/index.ts\n";
		},
		true,
	);
	assert.equal(result.status, "有新版");
	assert.equal(result.files, "src/index.ts");
});
test("invalid or unavailable registry replies never count as up to date", async () => {
	for (const invalid of ["{}", "null", '["0.5.0","0.5.1"]', '"file:./oops"', ""]) {
		await assert.rejects(checkUpstream("pi-tidy", "0.14.2", async () => invalid, true));
	}
	await assert.rejects(
		checkUpstream(
			"pi-tidy",
			"0.14.2",
			async () => {
				throw Error("offline");
			},
			true,
		),
		/offline/,
	);
});
