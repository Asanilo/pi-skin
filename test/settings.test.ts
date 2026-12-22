import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { harness } from "./panel-harness.ts";
import { openHome } from "../src/home/home-panel.ts";
import { homeSlots } from "../src/home/home.ts";
import { prefs, homeNav, placementDefaults } from "../src/settings/preferences.ts";
import { landing } from "../src/home/landing.ts";
import { adjustPortrait, adjustNav } from "../src/home/placement.ts";
import { state } from "../render/src/core/state.ts";
import { connectSettings } from "../tidy/skin.ts";
import { openTidySettingsPopup, TIDY_SETTINGS } from "../tidy/src/settings-popup.ts";
import { DEFAULT_CONFIG } from "../open-tui/extensions/open-tui/config.ts";
import { registerSettingsCommand } from "../open-tui/extensions/open-tui/settings-command.ts";
import { provideSettings, settingsLinks } from "../src/settings/settings-links.ts";
import { settingsPanel } from "../render/src/pi/settings.ts";
import { settingsPages } from "../src/settings/settings-pages.ts";

function fixture(t: TestContext) {
	const previous = process.env.PI_CODING_AGENT_DIR,
		saved = { ...prefs },
		initial = { ...state };
	const cwd = mkdtempSync(join(tmpdir(), "pi-display-"));
	t.after(() => {
		if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
		else process.env.PI_CODING_AGENT_DIR = previous;
		Object.assign(prefs, saved);
		Object.assign(state, initial);
		rmSync(cwd, { recursive: true, force: true });
	});
	process.env.PI_CODING_AGENT_DIR = cwd;
	Object.assign(prefs, { language: "en", layout: "side", stats: true, showPins: true });
	const file = join(cwd, "settings.json");
	writeFileSync(
		file,
		JSON.stringify({
			tidy: { userMessageStyle: "frame", custom: 17 },
			compaction: { reserveTokens: 4000 },
			other: true,
		}),
	);
	const pi = {
		events: new EventEmitter(),
		registerCommand() {},
		getSettings: () => ({}),
		getCommands: () =>
			["tidy", "open-tui", "better-render", "bookmarks"].map((name) => ({ name, source: "extension" })),
	} as any;
	let config = structuredClone(DEFAULT_CONFIG),
		aligned = "left",
		theme = "system";
	registerSettingsCommand(pi, {
		getConfig: () => config,
		onConfigChanged: (value) => {
			config = value;
		},
	});
	const apply = (next: { userMessageAlign: string }) => {
		aligned = next.userMessageAlign;
		return false;
	};
	connectSettings(pi, apply, (ctx, nested) =>
		openTidySettingsPopup(ctx, { onApply: apply, needsReload: () => false }, nested),
	);
	provideSettings(pi, () => ({
		panels: {
			"better-render": (ctx, nested) =>
				settingsPanel(
					ctx,
					() => {},
					() => {},
					() => "diagnostics",
					nested,
				),
		},
	}));
	const h = harness();
	const ctx = {
		mode: "tui",
		hasUI: true,
		cwd,
		ui: {
			...h.ui,
			notify: assert.fail,
			getAllThemes: () => [{ name: "system" }, { name: "pi-slate" }],
			setTheme(name: string) {
				theme = name;
				return { success: true };
			},
		},
	} as any;
	const menu = { slots: homeSlots(null), choices: [], updates: [], swap() {} };
	return {
		pi,
		ctx,
		h,
		menu,
		open: () => openHome(ctx, pi, menu, "Settings"),
		get aligned() {
			return aligned;
		},
		get theme() {
			return theme;
		},
		get config() {
			return config;
		},
		read: () => JSON.parse(readFileSync(file, "utf8")),
	};
}

test("settings group all Tidy choices once, sharing live alignment, preview and storage", async (t) => {
	const f = fixture(t),
		{ h, pi, ctx, menu } = f;
	const pages = settingsPages(pi, ctx, menu, {} as any);
	const ids = ["Messages", "Tools", "Content", "Advanced"]
		.flatMap((k) => pages.items(k))
		.map((i) => i.action)
		.filter((a) => a.startsWith("tidy:"))
		.map((a) => a.slice(5));
	assert.deepEqual(ids.sort(), TIDY_SETTINGS.map((s) => s.id).sort());
	const task = f.open();
	assert.doesNotMatch(h.lines().join(" "), /OpenTUI|Better Render|Tidy/);
	h.click("Message style");
	const x = () =>
		h
			.lines()
			.find((s) => s.includes("Did the tests pass?"))!
			.indexOf("Did the tests pass?");
	const before = x();
	assert.match(h.lines().join(" "), /📌/);
	h.click("Alignment");
	assert.equal(f.aligned, "right");
	assert.ok(x() > before);
	h.key("\x1b[D");
	assert.equal(f.aligned, "left");
	h.click("User frame");
	h.key(" ");
	assert.equal(f.read().tidy.userMessageStyle, undefined);
	assert.equal(f.read().tidy.custom, 17);
	assert.equal(f.read().other, true);
	h.click("Bookmark pins");
	assert.doesNotMatch(h.lines().join(" "), /📌/);
	h.key("\x1b");
	h.key("\r");
	assert.match(h.lines().join(" "), /Alignment/);
	h.key("\x1b");
	h.key("\x1b");
	await task;
});

test("all layouts support compact resizing, editor and renderer changes without exiting", async (t) => {
	const f = fixture(t),
		{ h } = f;
	state.enabled = true;
	for (const layout of ["center", "below", "side"] as const) {
		prefs.layout = layout;
		const task = f.open();
		h.click("Editor & status bar");
		const git = f.config.footerSegments.gitBranch;
		h.click("Git branch");
		assert.equal(f.config.footerSegments.gitBranch, !git);
		assert.equal(h.lines().join(" ").includes(" main"), !git);
		h.key("\x1b");
		h.click("Content rendering");
		const lines = state.lineNumbers;
		h.click("Line numbers");
		assert.equal(h.lines().join(" ").includes("1 │ const n"), !lines);
		for (const [columns, rows] of [
			[32, 21],
			[44, 40],
			[78, 28],
			[95, 27],
			[120, 38],
		]) {
			Object.assign(h.terminal, { columns, rows });
			h.lines();
		}
		h.key("\x1b");
		h.click("Tool calls");
		h.click("Fold turns");
		assert.ok(f.read().tidy.collapseTurns);
		h.key("\x1b");
		h.key("\x1b");
		await task;
	}
});

test("native settings retain sibling fields and report pending reload, theme changes use Pi", async (t) => {
	const f = fixture(t),
		{ h } = f;
	const task = f.open();
	h.click("Home & appearance");
	h.click("Theme");
	h.click("pi-slate");
	assert.equal(f.theme, "pi-slate");
	h.key("\x1b");
	h.key("\x1b");
	h.click("General");
	h.click("Auto-compact");
	h.click("Terminal images");
	await new Promise((resolve) => setImmediate(resolve));
	assert.match(h.lines().join(" "), /\/reload/);
	assert.deepEqual(f.read().compaction, { reserveTokens: 4000, enabled: false });
	assert.equal(f.read().terminal.showImages, false);
	assert.equal(f.read().tidy.custom, 17);
	h.key("\x1b");
	h.click("Advanced");
	h.click("Pi settings");
	assert.deepEqual(await task, { command: "/settings" });
});

const settle = () => new Promise((resolve) => setImmediate(resolve));
test("each advanced panel returns to its row; standalone entry closes without a parent", async (t) => {
	const f = fixture(t),
		{ h } = f;
	const task = f.open();
	h.click("Advanced");
	const commands = settingsLinks(f.pi).panels!;
	for (const [command, title] of [
		["open-tui", "OpenTUI"],
		["better-render", "Better Render"],
		["tidy", "Tidy"],
	]) {
		assert.doesNotMatch(h.lines().join(" "), /\/(?:tidy|open-tui|better-render)/);
		h.click(command);
		await settle();
		assert.ok(h.lines().some((s) => s.includes(title + "   Settings")));
		assert.match(h.lines().join(" "), /Esc Back/);
		if (command === "open-tui") {
			h.click("Footer");
			h.click("Git branch");
			assert.equal(f.config.footerSegments.gitBranch, false);
		}
		if (command === "better-render") {
			h.key("\t");
			assert.match(h.lines().join(" "), /diagnostics/);
		}
		if (command === "tidy") {
			for (const key of "userMessageAlign") h.key(key);
			h.click("Alignment");
			assert.equal(f.aligned, "right");
		}
		h.key("\x1b");
		await settle();
		assert.ok(h.lines().some((s) => s.includes("› " + command)));
	}
	assert.equal(f.aligned, "left");
	assert.equal(f.read().tidy.userMessageAlign, undefined);
	h.key("\x1b");
	assert.match(h.lines().join(" "), /Home & appearance/);
	h.key("\x1b");
	assert.equal(await task, undefined);
	for (const open of Object.values(commands)) {
		const panel = open(f.ctx, false);
		assert.match(h.lines().join(" "), /Esc Close/);
		h.key("\x1b");
		await panel;
	}
});

test("Tidy search, preview and explicit save in a small window", async (t) => {
	const f = fixture(t),
		{ h } = f;
	prefs.language = "zh";
	Object.assign(h.terminal, { columns: 34, rows: 21 });
	const panel = settingsLinks(f.pi).panels!.tidy(f.ctx, false);
	for (const key of "对齐") h.key(key);
	h.click("用户对齐");
	assert.equal(f.read().tidy.userMessageAlign, undefined);
	assert.equal(f.aligned, "right");
	h.click("Enter 保存");
	await panel;
	assert.equal(f.read().tidy.userMessageAlign, "right");
	assert.equal(f.read().tidy.custom, 17);
});

test("Logo selection and gradient editing are reversible and saved per instance", async (t) => {
	const f = fixture(t),
		{ h } = f;
	Object.assign(prefs, { paletteMode: "terminal", logoStyle: "classic" });
	const task = f.open();
	h.click("Home & appearance");
	h.click("Logo & colors");
	h.click("Star Pi");
	h.click("Color source");
	assert.equal(prefs.paletteMode, "theme");
	h.click("Color source");
	assert.equal(prefs.paletteMode, "custom");
	const previous = prefs.gradientStart;
	h.click("Start color");
	await settle();
	for (const ch of "123") h.key(ch);
	h.key("\r");
	assert.equal(prefs.gradientStart, previous);
	h.key("\x1b");
	await settle();
	h.click("Start color");
	await settle();
	for (const ch of "#3Fe0a1") h.key(ch);
	h.click("Enter save");
	await settle();
	assert.equal(prefs.gradientStart, "#3FE0A1");
	const saved = JSON.parse(readFileSync(join(f.ctx.cwd, "pi-skin.json"), "utf8"));
	assert.deepEqual(saved, { logoStyle: "star", paletteMode: "custom", gradientStart: "#3FE0A1" });
	h.key("\x1b");
	h.key("\x1b");
	h.key("\x1b");
	await task;
});

test("portrait placement previews changes, cancels and saves only on confirmation", async (t) => {
	const { ctx, h, menu, open } = fixture(t);
	Object.assign(prefs, placementDefaults, { portraitSource: "custom", showPortrait: true });
	let last = { ...placementDefaults };
	Object.assign(menu, {
		adjustPortrait: () =>
			adjustPortrait(ctx, (_w, _h, p) => {
				last = { ...p };
				return { lines: ["preview"], hits: [{ x: 0, y: 0, width: 1, height: 1, key: "art" }] };
			}),
	});
	const task = open();
	h.click("Home & appearance");
	h.click("Size & position");
	await settle();
	h.click("+");
	h.key("\x1b[D");
	h.click("↑");
	h.lines();
	assert.deepEqual(last, { portraitScale: 160, portraitX: -1, portraitY: -1 });
	h.key("\x1b");
	await settle();
	assert.equal(prefs.portraitScale, 150);
	h.click("Size & position");
	await settle();
	h.key("-");
	h.key("\x1b[C");
	h.click("Save");
	await settle();
	assert.deepEqual(JSON.parse(readFileSync(join(ctx.cwd, "pi-skin.json"), "utf8")), {
		portraitScale: 140,
		portraitX: 1,
		portraitY: 0,
	});
	h.key("\x1b");
	h.key("\x1b");
	await task;
});

test("home layout preview moves the logo and menu together or separately, and saves independent gaps", async (t) => {
	const { ctx, h, menu, open } = fixture(t);
	prefs.homeNav = homeNav();
	let latest = homeNav();
	Object.assign(menu, {
		adjustNav: () =>
			adjustNav(ctx, (width, height, nav) => {
				const view = landing(ctx.ui.theme, {
					width,
					height,
					nav,
					fresh: true,
					frame: -1,
					color: "accent",
					slots: [...menu.slots, "Exit"],
					signature: "Hello",
				});
				latest = view.nav;
				return view;
			}),
	});
	const task = open();
	h.click("Home & appearance");
	h.click("Logo & menu layout");
	await settle();
	h.click("→");
	h.click("Logo");
	h.click("↑");
	h.click("Menu");
	h.click("←");
	h.click("Spacing");
	h.click("2–3");
	h.click("+");
	h.lines();
	assert.deepEqual(latest, { logoX: 1, menuX: 0, logoY: -1, gaps: [3, 1, 2, 1, 1] });
	h.click("Save");
	await settle();
	const stored = JSON.parse(readFileSync(join(ctx.cwd, "pi-skin.json"), "utf8"));
	assert.deepEqual(stored.homeNav, latest);
	h.click("Logo & menu layout");
	await settle();
	h.click("Spacing");
	h.click("All items");
	h.click("+");
	h.lines();
	assert.deepEqual(latest.gaps, [3, 2, 2, 2, 2]);
	h.key("0");
	h.lines();
	assert.deepEqual(latest, homeNav());
	h.key("\x1b");
	await settle();
	assert.deepEqual(prefs.homeNav, stored.homeNav);
	h.key("\x1b");
	h.key("\x1b");
	await task;
});

test("saving display and renderer settings preserves custom fields and rejects malformed files", async (t) => {
	fixture(t);
	const { readConfig, updateConfig } = await import("../src/settings/config.ts");
	const file = join(process.env.PI_CODING_AGENT_DIR!, "pi-skin.json");
	writeFileSync(file, JSON.stringify({ extra: 12, betterRender: { extension: true } }));
	updateConfig({ betterRender: { math: "off" } });
	updateConfig({ language: "en" });
	assert.deepEqual(readConfig(), {
		extra: 12,
		language: "en",
		betterRender: { extension: true, math: "off" },
	});
	for (const value of ["[]", "null", "{"]) {
		writeFileSync(file, value);
		assert.throws(() => updateConfig({ language: "zh" }));
		assert.equal(readFileSync(file, "utf8"), value);
	}
});

test("the private hook guard matches both pinned Pi packages", async () => {
	const { supportedPi, compatible } = await import("../src/integrations/pi.ts");
	assert.equal(compatible, true);
	for (const file of ["../package.json", "../open-tui/package.json", "../tidy/package.json"]) {
		const manifest = JSON.parse(readFileSync(new URL(file, import.meta.url), "utf8"));
		for (const version of Object.values(manifest.peerDependencies)) assert.equal(version, supportedPi, file);
	}
});
