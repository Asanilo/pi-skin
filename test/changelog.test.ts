import { Markdown } from "@earendil-works/pi-tui";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { join } from "node:path";
import { mkdtempSync, writeFileSync } from "node:fs";
import {
	DefaultPackageManager,
	getAgentDir,
	initTheme,
	InteractiveMode,
	VERSION,
} from "@earendil-works/pi-coding-agent";
import { Changelogs } from "../src/home/changelog.ts";
import { openHome } from "../src/home/home-panel.ts";
import { homeMenu, homeSlots } from "../src/home/home.ts";
import { readConfig, updateConfig } from "../src/settings/config.ts";
import { prefs } from "../src/settings/preferences.ts";
import { harness } from "./panel-harness.ts";

function fixture(t: TestContext) {
	const previous = getAgentDir(),
		initial = { ...prefs };
	const dir = mkdtempSync(join(previous, "news-"));
	process.env.PI_CODING_AGENT_DIR = dir;
	Object.assign(prefs, { language: "en", layout: "center", updateBadge: true });
	t.after(() => {
		process.env.PI_CODING_AGENT_DIR = previous;
		Object.assign(prefs, initial);
	});
	updateConfig({ other: true });
	const changelogPath = join(dir, "CHANGELOG.md");
	writeFileSync(
		changelogPath,
		[
			"## [2.0.0]",
			"New feature",
			...Array(55).fill("more\n"),
			"Last line",
			"## [1.0.0]",
			"Earlier release",
		].join("\n"),
	);
	const sourceInfo = { origin: "package", baseDir: dir, source: "npm:demo", changelogPath };
	return {
		ui: { requestRender() {} },
		session: { resourceLoader: { getExtensions: () => ({ extensions: [{ sourceInfo }] }) } },
		readPackageJson: () => ({ name: "demo", version: "2.0.0" }),
		startupNoticesShown: false,
		changelogMarkdown: "Pi changes",
		extensionChangelogUpdates: [{ name: "demo", version: "2.0.0", markdown: "Package changes" }],
	};
}

test("Startup logs only move to the matching skin and fall back when the source cannot be opened", (t) => {
	const host = fixture(t);
	const proto = InteractiveMode.prototype as any;
	const original = t.mock.method(proto, "showLoadedResources", () => {});
	const menu = homeMenu({ registerCommand() {} } as any, undefined);
	try {
		menu.attach(host.ui as any);
		proto.showLoadedResources.call({ ...host, ui: {} });
		proto.showLoadedResources.call({ ...host, session: undefined });
		assert.equal(original.mock.callCount(), 2);
		assert.deepEqual(readConfig(), { other: true });
		proto.showLoadedResources.call(host);
		assert.equal(original.mock.callCount(), 3);
		assert.equal(host.startupNoticesShown, true);
		assert.ok(menu.unread);
		assert.equal(menu.count, 0);
		assert.deepEqual(readConfig(), {
			other: true,
			unreadChangelogs: { pi: VERSION, "package:demo": "2.0.0" },
		});
	} finally {
		menu.attach();
	}
	assert.equal(proto.showLoadedResources, original);
});

test("Reading one package preserves other unread notes across restarts and never checks or installs", async (t) => {
	const host = fixture(t);
	initTheme("dark", false);
	t.mock.method(DefaultPackageManager.prototype, "listConfiguredPackages", () => [
		{ source: "npm:demo", scope: "user", filtered: false },
	]);
	const checks = t.mock.method(DefaultPackageManager.prototype, "checkForAvailableUpdates", async () => []);
	const h = harness();
	const news = new Changelogs();
	assert.ok(news.capture(host));
	const menu = { news, slots: homeSlots(null), choices: [], updates: ["demo"], swap() {} };
	const open = () =>
		openHome(
			{ ui: h.ui, cwd: getAgentDir(), isProjectTrusted: () => false } as any,
			{ getCommands: () => [] } as any,
			menu,
			"Extensions",
		);
	let panel = open();
	assert.match(h.lines().join(" "), /Packages ● ↑1/);
	h.click("What's New");
	assert.match(h.lines().join(" "), /New feature/);
	assert.deepEqual(readConfig().unreadChangelogs, { pi: VERSION });
	h.key("\x1b[F");
	assert.match(h.lines().join(" "), /Last line/);
	h.click(" › ");
	assert.match(h.lines().join(" "), /Earlier release/);
	h.key("\x1b[D");
	assert.match(h.lines().join(" "), /New feature/);
	h.key("\x1b");
	assert.match(h.lines().join(" "), /Official ●.*Packages ↑1/);
	h.key("\x1b");
	await panel;
	menu.news = new Changelogs();
	menu.news.capture({ ...host, changelogMarkdown: "", extensionChangelogUpdates: [] });
	assert.ok(menu.news.any);
	assert.ok(!menu.news.hasPackages);
	panel = open();
	h.key("\x1b[D");
	h.key("l");
	assert.ok(h.lines().join(" ").includes(VERSION));
	assert.deepEqual(readConfig(), { other: true });
	h.click("‹  ");
	assert.match(h.lines().join(" "), /Packages ↑1/);
	h.key("\x1b");
	await panel;
	assert.equal(checks.mock.callCount(), 0);
});

test("The reader skips side artwork, reuses pages, and reloads replaced notes", async (t) => {
	const host = fixture(t);
	initTheme("dark", false);
	prefs.layout = "side";
	const news = new Changelogs();
	assert.ok(news.capture(host));
	const log = news.packages.get("npm:demo")!;
	const h = harness();
	t.mock.method(DefaultPackageManager.prototype, "listConfiguredPackages", () => []);
	const art = t.mock.fn(() => [""]);
	const rendered = t.mock.method(Markdown.prototype, "render");
	const panel = openHome(
		{ ui: h.ui, cwd: getAgentDir(), isProjectTrusted: () => false } as any,
		{ getCommands: () => [] } as any,
		{ news, slots: homeSlots(null), choices: [], updates: [], swap() {} },
		"Extensions",
		art,
	);
	h.lines();
	const count = art.mock.callCount();
	assert.ok(count > 0);
	h.key("l");
	assert.match(h.lines().join(" "), /New feature/);
	const page = rendered.mock.calls.at(-1)!.this;
	h.key("\x1b[C");
	assert.match(h.lines().join(" "), /Earlier release/);
	h.key("\x1b[D");
	h.lines();
	assert.equal(rendered.mock.calls.at(-1)!.this, page);
	assert.equal(art.mock.callCount(), count);
	h.key("\x1b");
	h.lines();
	assert.ok(art.mock.callCount() > count);
	h.key("l");
	h.terminal.columns = 60;
	h.lines();
	assert.equal(rendered.mock.calls.at(-1)!.this, page);
	h.key("\x1b");
	writeFileSync(log.file, "## [2.0.1]\nFresh notes\n");
	h.key("l");
	assert.match(h.lines().join(" "), /Fresh notes/);
	h.key("\x1b");
	h.key("\x1b");
	await panel;
});
