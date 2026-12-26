import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { packageTargets } from "../src/home/update-sources.ts";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { DefaultPackageManager, getAgentDir } from "@earendil-works/pi-coding-agent";
import { harness } from "./panel-harness.ts";
import { openHome } from "../src/home/home-panel.ts";
import { homeSlots } from "../src/home/home.ts";
import { prefs } from "../src/settings/preferences.ts";
import type { Menu } from "../src/settings/settings-pages.ts";

const settle = () => new Promise((resolve) => setImmediate(resolve));
function fixture(t: TestContext) {
	const initial = { ...prefs },
		offline = process.env.PI_OFFLINE;
	delete process.env.PI_OFFLINE;
	Object.assign(prefs, { language: "en", layout: "center", updateBadge: true });
	t.after(() => {
		Object.assign(prefs, initial);
		if (offline !== undefined) process.env.PI_OFFLINE = offline;
		else delete process.env.PI_OFFLINE;
	});
	const h = harness();
	const sources = [
		"npm:demo",
		"npm:@org/second",
		"git:github.com/demo/addon",
		"npm:locked@1.0.0",
		"./local/pi-skin",
	];
	const pkg = t.mock.method(DefaultPackageManager.prototype, "listConfiguredPackages", () =>
		sources.map((source) => ({ source, scope: "user", filtered: false })),
	);
	const check = t.mock.method(DefaultPackageManager.prototype, "checkForAvailableUpdates", async () => [
		{ source: sources[0], displayName: "demo" },
		{ source: sources[1], displayName: "@org/second" },
		{ source: sources[2], displayName: "github.com/demo/addon" },
	]);
	const release = t.mock.method(globalThis, "fetch", async () => Response.json({ version: "1.13.0" }));
	const calls: string[][] = [];
	let finish!: (value: any) => void;
	const pi = {
		getCommands: () => [{ name: "demo", source: "extension", sourceInfo: { source: "npm:demo" } }],
		exec(command: string, args: string[]) {
			calls.push([command, ...args]);
			return new Promise((resolve) => {
				finish = resolve;
			});
		},
	};
	const menu: Menu = { slots: homeSlots(null), choices: [], updates: [], swap() {} };
	const open = () =>
		openHome(
			{ ui: h.ui, cwd: process.cwd(), isProjectTrusted: () => false } as any,
			pi as any,
			menu,
			"Extensions",
		);
	return {
		h,
		menu,
		calls,
		release,
		pkg,
		check,
		open,
		async done(stdout: string, code = 0, stderr = "") {
			finish({ stdout, code, stderr });
			await settle();
		},
	};
}
test("Check never installs. Each update uses the selected configured source, with no bulk fallback", async (t) => {
	const { h, menu, calls, check, open, done } = fixture(t);
	let panel = open();
	h.key("u");
	h.click("Check");
	await settle();
	assert.equal(check.mock.callCount(), 1);
	assert.equal(calls.length, 0);
	assert.deepEqual(menu.updates, ["demo", "@org/second", "github.com/demo/addon"]);
	assert.doesNotMatch(h.lines().join(" "), /local\/pi-skin/);
	h.click("@org/second");
	h.click("Update");
	h.key("u");
	h.key("\x1b");
	await panel;
	panel = open();
	h.key("u");
	assert.deepEqual(calls, [["pi", "update", "--extension", "npm:@org/second"]]);
	await done("Updated 1 package:\n npm:@org/second 1 -> 2");
	assert.deepEqual(menu.updates, ["demo", "github.com/demo/addon"]);
	assert.match(h.lines().join(" "), /\/reload/);
	h.click("github.com/demo/addon");
	h.key("u");
	assert.deepEqual(calls[1], ["pi", "update", "--extension", "git:github.com/demo/addon"]);
	await done("", 1, "network error");
	assert.match(h.lines().join(" "), /network error/);
	assert.equal(menu.updates.length, 2);
	h.click("locked");
	h.key("u");
	assert.equal(calls.length, 2);
	h.click("Commands");
	assert.match(h.lines().join(" "), /demo/);
	h.key("\x1b");
	h.lines();
	h.key("\x1b");
	await panel;
});
test("Official check and update stay independent of extension updates", async (t) => {
	const { h, menu, calls, check, open, release, done } = fixture(t);
	const panel = open();
	h.click("Official");
	h.key("\r");
	await settle();
	assert.equal(release.mock.callCount(), 1);
	assert.equal(check.mock.callCount(), 0);
	assert.equal(calls.length, 0);
	assert.match(h.lines().join(" "), /1\.13\.0/);
	h.click("Update");
	assert.deepEqual(calls, [["pi", "update", "--self"]]);
	await done("Updated pi from 1.12.0 to 1.13.0");
	assert.equal(menu.piUpdate, undefined);
	assert.match(h.lines().join(" "), /Restart Pi/);
	h.key("\x1b");
	await panel;
});
test("Extensions remains viewable offline in all layouts, with no checks or installs", async (t) => {
	const { h, menu, calls, check, open, release } = fixture(t);
	process.env.PI_OFFLINE = "1";
	menu.updates = ["demo"];
	Object.assign(prefs, { language: "zh" });
	for (const layout of ["side", "below", "center"] as const) {
		prefs.layout = layout;
		h.terminal.columns = 118;
		h.terminal.rows = 38;
		const panel = open();
		assert.match(h.lines().join(" "), /离线模式/);
		h.key("u");
		h.key("\r");
		h.click("官方");
		h.key("u");
		h.key("\r");
		for (const [w, r] of [
			[46, 26],
			[80, 28],
			[36, 22],
			[122, 44],
		]) {
			h.terminal.columns = w;
			h.terminal.rows = r;
			h.lines();
		}
		h.key("\x1b");
		await panel;
	}
	assert.equal(release.mock.callCount() + check.mock.callCount() + calls.length, 0);
});


function inventoryFixture(t: TestContext) {
	const old = process.env.PI_CODING_AGENT_DIR;
	const agent = mkdtempSync(join(getAgentDir(), "packages-"));
	process.env.PI_CODING_AGENT_DIR = agent;
	t.after(() => {
		if (old === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = old;
		rmSync(agent, { recursive: true, force: true });
	});
	const dir = join(agent, "local/.pi-extensions/manager");
	mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(dir, "inventory.json"),
		JSON.stringify({
			"pi-skin": { kind: "Git", path: "local/pi-skin", version: "abc12345" },
			"ask-user-question": { kind: "Patched", path: "extensions/ask-user-question.ts", version: "bcd12345" },
		}),
	);
	return agent;
}

test("one suite, local standalone tools and directory hooks are listed without commands", (t) => {
	const agent = inventoryFixture(t);
	const records = [
		"./local/pi-skin/open-tui",
		"./local/pi-skin/tidy",
		"./local/pi-skin",
		"./local/pi-exa-lite",
		"npm:demo",
	].map((source) => ({ source, scope: "user" as const, filtered: false }));
	const items = packageTargets(
		records,
		["ask-user-question.ts", "alma-live.ts", "hooks/src/index.ts", "hooks/other.ts"].map((f) =>
			join(agent, "extensions", f),
		),
	);
	assert.deepEqual(
		items.map((i) => [i.name, i.kind]),
		[
			["Pi Skin", "Git"],
			["pi-exa-lite", "Local"],
			["demo", "npm"],
			["ask-user-question", "Patched"],
			["alma-live", "Local"],
			["hooks", "Local"],
		],
	);
	assert.equal(items[0].aliases?.length, 2);
	assert.equal(items[3].managed?.key, "ask-user-question");
	assert.equal(items[4].managed, undefined);
	assert.equal(items[4].pinned, true);
});

test("managed update uses the checked collection commit, never native pi update", async (t) => {
	const agent = inventoryFixture(t);
	const { h, menu, open, done, calls } = fixture(t);
	const panel = open();
	h.click("Check");
	await settle();
	const helper = join(agent, "local/.pi-extensions/manager/scripts/panel.mjs");
	assert.deepEqual(calls[0], [process.execPath, helper, "check", agent]);
	const ref = "a".repeat(40);
	await done(JSON.stringify({ ref, items: { "local/pi-skin": { status: "ready", version: "bbcc1122" } } }));
	h.click("Pi Skin");
	h.key("u");
	assert.deepEqual(calls[1], [process.execPath, helper, "update", agent, "pi-skin", ref]);
	await done(JSON.stringify({ updated: "local/pi-skin" }));
	assert.match(h.lines().join(" "), /Restart Pi/);
	assert.equal(menu.updates.length, 3);
	h.key("u");
	assert.equal(calls.length, 2);
	h.key("\x1b");
	await panel;
});

test("a patch conflict is visible but cannot be installed", async (t) => {
	inventoryFixture(t);
	const { h, open, done, calls } = fixture(t);
	const panel = open();
	h.key("c");
	await settle();
	await done(JSON.stringify({ ref: "b".repeat(40), items: { "local/pi-skin": { status: "conflict" } } }));
	h.click("Pi Skin");
	assert.match(h.lines().join(" "), /Patch check failed/);
	h.key("u");
	assert.equal(calls.length, 1);
	h.key("\x1b");
	await panel;
});
