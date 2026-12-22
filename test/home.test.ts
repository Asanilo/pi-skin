import { test } from "node:test";
import assert from "node:assert/strict";
import { harness } from "./panel-harness.ts";
import { homeMenu, homeSlots, replaceSlot } from "../src/home/home.ts";

test("home has four stable slots; swap existing entries or substitute a new one", () => {
	const slots = homeSlots(null);
	assert.deepEqual(slots, ["Resume", "Skills", "Update", "Settings"]);
	assert.deepEqual(replaceSlot(slots, 0, "Settings"), ["Settings", "Skills", "Update", "Resume"]);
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
			{ ui: h.ui } as any,
			pi as any,
			{ slots: homeSlots(null), choices: [], updates: ["test"], swap() {} },
			"Update",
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

test("Pi and package notices share one badge and stay separate in Update", async (t) => {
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
	const panel = menu.open("Update", { mode: "tui", hasUI: true, ui: h.ui } as any);
	for (const columns of [112, 43]) {
		h.terminal.columns = columns;
		const view = h.lines().join("\n");
		assert.match(view, /→  1\.11\.0/);
		assert.match(view, /pi update/);
		assert.match(view, /pi.dev\/changelog/);
	}
	h.key("\x1b[C");
	assert.match(h.lines().join(" "), /pi update --extensions/);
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
	assert.deepEqual(homeSlots(["Models", "Extensions", "Prompts", "Settings"]), [
		"Models",
		"Update",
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

test("Update runs one scoped CLI operation at a time, even after closing and reopening", async (t) => {
	const initial = { ...prefs },
		offline = process.env.PI_OFFLINE;
	delete process.env.PI_OFFLINE;
	Object.assign(prefs, { language: "en", layout: "side" });
	t.after(() => {
		Object.assign(prefs, initial);
		if (offline !== undefined) process.env.PI_OFFLINE = offline;
	});
	const menu = {
		slots: homeSlots(null),
		choices: [],
		updates: ["demo-extension"],
		swap() {},
		piUpdate: { version: "1.11.0" },
	};
	const h = harness();
	const calls: unknown[][] = [];
	let complete!: (output: any) => void;
	const pi = {
		getCommands: () => [],
		exec(command: string, args: string[], options: { cwd: string }) {
			calls.push([command, args, options.cwd]);
			return new Promise((resolve) => {
				complete = resolve;
			});
		},
	};
	const open = () => openHome({ ui: h.ui, cwd: "/fixture" } as any, pi as any, menu, "Update");
	const settle = async (stdout: string, code = 0, stderr = "") => {
		complete({ stdout, code, stderr });
		await new Promise((resolve) => setImmediate(resolve));
	};
	let panel = open();
	h.click("Update now");
	h.key("\r");
	assert.match(h.lines().join("\n"), /Updating/);
	h.key("\x1b");
	await panel;
	panel = open();
	h.click("Extensions");
	h.key("\r");
	assert.deepEqual(calls, [["pi", ["update", "--self"], "/fixture"]]);
	await settle("Updated pi from 1.10.0 to 1.11.0");
	assert.equal(menu.piUpdate, undefined);
	assert.deepEqual(menu.updates, ["demo-extension"]);
	h.click("Official");
	assert.match(h.lines().join(" "), /Restart Pi/);
	h.click("Extensions");
	h.click("Update now");
	assert.deepEqual(calls[1], ["pi", ["update", "--extensions"], "/fixture"]);
	await settle("No packages were updated, see the warnings above");
	assert.match(h.lines().join(" "), /Retry/);
	assert.deepEqual(menu.updates, ["demo-extension"]);
	h.click("Retry");
	await settle("", 1, "network error");
	assert.match(h.lines().join(" "), /network error/);
	h.click("Retry");
	await settle("Updated 1 package:\n  npm:demo-extension 1.0.0 -> 1.0.1");
	assert.deepEqual(menu.updates, []);
	assert.match(h.lines().join(" "), /\/reload/);
	h.key("\x1b");
	await panel;
});

test("Update supports both languages, small terminals and offline mode without invoking the CLI", async (t) => {
	const initial = { ...prefs },
		offline = process.env.PI_OFFLINE;
	process.env.PI_OFFLINE = "1";
	t.after(() => {
		Object.assign(prefs, initial);
		if (offline === undefined) delete process.env.PI_OFFLINE;
		else process.env.PI_OFFLINE = offline;
	});
	let invoked = false;
	for (const layout of ["side", "below", "center"]) {
		Object.assign(prefs, { language: "zh", layout });
		const h = harness();
		const menu = { slots: homeSlots(null), choices: [], updates: ["a", "b"], swap() {} };
		const panel = openHome(
			{ ui: h.ui } as any,
			{
				getCommands: () => [],
				exec() {
					invoked = true;
				},
			} as any,
			menu,
			"Update",
		);
		assert.match(h.lines().join(" "), /pi update --extensions/);
		h.click("官方");
		assert.match(h.lines().join(" "), /离线模式/);
		h.key("\r");
		h.key("\x1b[C");
		assert.match(h.lines().join(" "), /pi update --extensions/);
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
	assert.equal(invoked, false);
});
