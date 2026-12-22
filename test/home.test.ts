import { test } from "node:test";
import assert from "node:assert/strict";
import { harness } from "./panel-harness.ts";
import { homeMenu, homeSlots, replaceSlot } from "../src/home/home.ts";

test("home has four stable slots; swap existing entries or substitute a new one", () => {
	const slots = homeSlots(null);
	assert.deepEqual(slots, ["Resume", "Skills", "Extensions", "Settings"]);
	assert.deepEqual(replaceSlot(slots, 0, "Settings"), ["Settings", "Skills", "Extensions", "Resume"]);
	assert.deepEqual(replaceSlot(slots, 2, "Prompts"), ["Resume", "Skills", "Prompts", "Settings"]);
	assert.deepEqual(homeSlots(["Resume", "Skills", "Skills", "Settings"]), slots);
	assert.deepEqual(homeSlots(["Resume", "Skills", "Unknown", "Settings"]), slots);
});

test("home launches known panels, protects drafts and only inserts a skill", async () => {
	const submits: string[] = [];
	const h = harness();
	let draft = "";
	const menu = homeMenu(
		{
			registerCommand() {},
			getCommands: () => [
				{ name: "skill:test", source: "skill" },
				{ name: "tidy", source: "extension" },
			],
		} as any,
		null,
	);
	menu.attach({ getFocusedComponent: () => ({ onSubmit: (s: string) => submits.push(s) }) } as any);
	const ctx = {
		mode: "tui",
		hasUI: true,
		isIdle: () => true,
		ui: {
			...h.ui,
			notify() {},
			getEditorText: () => draft,
			setEditorText: (s: string) => {
				draft = s;
			},
		},
	} as any;
	const resume = menu.open("Resume", ctx);
	h.key("\x1b");
	await resume;
	const panel = menu.open("Settings", ctx);
	h.click(prefs.language === "zh" ? "高级" : "Advanced");
	h.click("tidy");
	await panel;
	draft = "草稿";
	const blocked = menu.open("Settings", ctx);
	h.click(prefs.language === "zh" ? "高级" : "Advanced");
	h.click("tidy");
	await blocked;
	const skills = menu.open("Skills", ctx);
	h.key("\r");
	await skills;
	menu.attach();
	assert.equal(draft, "/skill:test 草稿");
	assert.deepEqual(submits, ["/tidy"]);
});

import { logoSweep } from "../src/home/logo.ts";
test("Pi sweep finishes once, replay can stop without later redraws", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let renders = 0;
	const sweep = logoSweep(() => renders++);
	sweep.play();
	sweep.play();
	for (let i = 0; i < 8; i++) t.mock.timers.tick(85);
	assert.equal(sweep.frame, -1);
	assert.equal(renders, 8);
	sweep.play();
	sweep.stop();
	t.mock.timers.tick(500);
	assert.equal(renders, 9);
});

import { prefs } from "../src/settings/preferences.ts";
import { openHome } from "../src/home/home-panel.ts";
test("all three layouts switch directly between sections and survive resize", async (t) => {
	const initial = { ...prefs };
	t.after(() => {
		Object.assign(prefs, initial);
	});
	for (const layout of ["center", "below", "side"] as const) {
		Object.assign(prefs, { layout, language: "en" });
		const h = harness();
		const pi = {
			getCommands: () => [
				{ name: "open-tui", source: "extension", sourceInfo: { source: "npm:pi-open-tui" } },
			],
		};
		const task = openHome(
			{ ui: h.ui, cwd: process.cwd(), isProjectTrusted: () => false } as any,
			pi as any,
			{ slots: homeSlots(null), choices: [], updates: ["test"], swap() {} },
			"Extensions",
		);
		h.click("Settings");
		assert.match(h.lines().join(" "), /Language/);
		h.click("Skills");
		assert.match(h.lines().join(" "), /No matches/);
		h.terminal.columns = 44;
		h.terminal.rows = 23;
		h.lines();
		h.key("\x1b");
		assert.equal(await task, undefined);
	}
});

import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPreferences } from "../src/settings/preferences.ts";
import { InteractiveMode } from "@earendil-works/pi-coding-agent";
test("language, surface and layout persist without replacing existing renderer settings", async (t) => {
	const original = { ...prefs };
	const dir = mkdtempSync(join(tmpdir(), "skin-display-"));
	const path = join(dir, "pi-skin.json");
	const old = process.env.PI_CODING_AGENT_DIR;
	t.after(() => {
		if (old === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = old;
		Object.assign(prefs, original);
		rmSync(dir, { recursive: true, force: true });
	});
	process.env.PI_CODING_AGENT_DIR = dir;
	writeFileSync(path, JSON.stringify({ betterRender: { enabled: false } }));
	Object.assign(prefs, loadPreferences());
	const h = harness();
	const task = openHome(
		{ ui: h.ui } as any,
		{ getCommands: () => [] } as any,
		{ slots: homeSlots(null), choices: [], updates: [], swap() {} },
		"Settings",
	);
	h.click("English");
	h.click("Transparent");
	h.click("C Side");
	assert.match(h.lines().join(" "), /Language/);
	assert.equal(loadPreferences().layout, "side");
	assert.equal(loadPreferences().surface, "transparent");
	assert.equal(loadPreferences().language, "en");
	h.click("A Center");
	h.click("简体中文");
	h.click("实心");
	assert.match(h.lines().join(" "), /外观/);
	h.key("\x1b");
	await task;
	assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), {
		betterRender: { enabled: false },
		layout: "center",
		language: "zh",
		surface: "solid",
	});
});

test("package update summary is scoped to the skin header and restored on detach", () => {
	const proto = InteractiveMode.prototype as any,
		original = proto.showPackageUpdateNotification;
	const menu = homeMenu({ registerCommand() {} } as any, undefined);
	const ui = { requestRender() {} };
	menu.attach(ui as any);
	try {
		proto.showPackageUpdateNotification.call({ ui }, ["pi-background"]);
		assert.equal(menu.count, prefs.updateBadge ? 1 : 0);
	} finally {
		menu.attach();
	}
	assert.equal(proto.showPackageUpdateNotification, original);
});

import { SessionManager } from "@earendil-works/pi-coding-agent";
test("Resume shares all layouts, filters session names, skips current session and hands off the chosen file", async (t) => {
	const original = { ...prefs };
	t.after(() => Object.assign(prefs, original));
	const fixture = (id: string) => ({
		id,
		path: "/fixture/" + id + ".jsonl",
		name: "Project " + id,
		cwd: "/fixture",
		firstMessage: "notes",
		allMessagesText: "notes",
		messageCount: 2,
		created: new Date(),
		modified: new Date(),
	});
	t.mock.method(SessionManager, "list", async () => ["current", "one", "two"].map(fixture));
	for (const layout of ["center", "below", "side"] as const) {
		Object.assign(prefs, { layout, language: "en" });
		const h = harness();
		const ctx = {
			ui: h.ui,
			sessionManager: {
				getCwd: () => "/fixture",
				getSessionDir: () => "/fixture",
				getSessionId: () => "current",
			},
		};
		const task = openHome(
			ctx as any,
			{ getCommands: () => [] } as any,
			{ slots: homeSlots(null), choices: [], updates: [], swap() {} },
			"Settings",
		);
		h.click("Resume");
		await new Promise((resolve) => setImmediate(resolve));
		const rows = h.lines().join(" ");
		assert.match(rows, /Project one/);
		assert.doesNotMatch(rows, /Project current/);
		for (const ch of "two") h.key(ch);
		assert.doesNotMatch(h.lines().join(" "), /Project one/);
		h.click("Project two");
		assert.deepEqual(await task, { session: "/fixture/two.jsonl" });
	}
});

test("Pi and package notices share one badge and stay separate in Extensions", async (t) => {
	const proto = InteractiveMode.prototype as any;
	const original = proto.showNewVersionNotification;
	const initial = { ...prefs };
	Object.assign(prefs, { language: "en", layout: "center", updateBadge: true });
	let fallbacks = 0;
	proto.showNewVersionNotification = () => fallbacks++;
	const menu = homeMenu({ registerCommand() {}, getCommands: () => [] } as any, undefined);
	const ui = { requestRender() {} };
	t.after(() => {
		menu.attach();
		proto.showNewVersionNotification = original;
		Object.assign(prefs, initial);
	});
	menu.attach(ui as any);
	const release = { version: "1.11.0" };
	proto.showNewVersionNotification.call({ ui: {} }, release);
	assert.equal(fallbacks, 1);
	proto.showNewVersionNotification.call({ ui }, release);
	proto.showPackageUpdateNotification.call({ ui }, ["sample"]);
	proto.showNewVersionNotification.call({ ui }, release);
	assert.equal(menu.count, 2);
	prefs.updateBadge = false;
	assert.equal(menu.count, 0);
	const h = harness();
	const panel = menu.open("Extensions", {
		cwd: process.cwd(),
		isProjectTrusted: () => false,
		mode: "tui",
		hasUI: true,
		ui: h.ui,
	} as any);
	h.key("\x1b[D");
	for (const columns of [112, 43]) {
		h.terminal.columns = columns;
		const view = h.lines().join("\n");
		assert.match(view, /→  1\.11\.0/);
		assert.match(view, /Check/);
		assert.match(view, /pi.dev\/changelog/);
	}
	h.key("\x1b[C");
	assert.match(h.lines().join(" "), /No npm or Git packages/);
	h.key("\x1b");
	await panel;
	menu.attach();
	proto.showNewVersionNotification.call({ ui }, release);
	assert.equal(fallbacks, 2);
	const custom = homeMenu({ registerCommand() {} } as any, ["Settings", "Resume", "Skills", "Models"]);
	try {
		custom.attach(ui as any);
		proto.showNewVersionNotification.call({ ui }, release);
		assert.equal(fallbacks, 3);
	} finally {
		custom.attach();
	}
});

test("existing home layouts retain the position of the renamed Update shortcut", () => {
	assert.deepEqual(homeSlots(["Models", "Update", "Prompts", "Settings"]), [
		"Models",
		"Extensions",
		"Prompts",
		"Settings",
	]);
	assert.deepEqual(homeSlots(["Settings", "Resume", "Skills", "Models"]), [
		"Settings",
		"Resume",
		"Skills",
		"Models",
	]);
});

test("Exit gracefully shuts down only when idle with an empty editor and queue", async () => {
	const menu = homeMenu({ registerCommand() {} } as any, null);
	let exit = 0,
		draft = "draft",
		active = false,
		pending = false;
	const ctx = {
		hasUI: true,
		mode: "tui",
		ui: { getEditorText: () => draft, notify() {} },
		isIdle: () => !active,
		hasPendingMessages: () => pending,
		shutdown: () => exit++,
	} as any;
	await menu.open("Exit", ctx);
	draft = "";
	active = true;
	await menu.open("Exit", ctx);
	active = false;
	pending = true;
	await menu.open("Exit", ctx);
	assert.equal(exit, 0);
	pending = false;
	await menu.open("Exit", ctx);
	assert.equal(exit, 1);
});
