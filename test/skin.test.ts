import { historyHook } from "../src/messages/messages.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { tmpdir } from "node:os";
import { SessionManager } from "@earendil-works/pi-coding-agent";
import { visibleWidth, stripTerminalSequences } from "@earendil-works/pi-tui";
import { entries } from "../src/messages/bookmarks.ts";
import { editorPaths, clipboardPaths, pictures } from "../src/images/sources.ts";
import { renderMarkdown } from "../render/src/pi/rich-markdown.ts";
import { createMathRenderer } from "../render/src/pi/formula.ts";
import { plainStyle } from "../render/src/core/style.ts";
import { state, bumpVersion } from "../render/src/core/state.ts";

const md =
	"|名称| price |\n|---|---:|\n| 绿茶 **Tea** | `3` |\n| [链接](https://example.org) | 21 |\n|多行<br>cell|1|";
const style = { ...plainStyle(), headerBg: "\x1b[44m", codeBg: "\x1b[45m" };
const math = createMathRenderer(() => "#ffffff");
test("CJK, inline markup, resize, streaming, stripe toggle", () => {
	for (const streaming of [true, false]) {
		for (const width of [60, 12, 28, 60]) {
			const lines = renderMarkdown(md, width, { style, math, streaming });
			assert.ok(
				lines.every((l) => visibleWidth(l) <= width),
				lines.join("\n"),
			);
			const body = stripTerminalSequences(lines.join("\n"));
			assert.match(body, /绿茶/);
			if (width === 60) {
				assert.match(body, /╭─+┬/);
				assert.match(body, /链接/);
				assert.match(body, /多行[^\n]*\n[^\n]*cell/);
				assert.equal(body.match(/├/g)?.length, 1);
				assert.ok(lines.find((l) => l.includes("price"))?.includes(style.headerBg));
				assert.ok(lines.find((l) => l.includes("链接"))?.includes(style.codeBg));
				assert.ok(!lines.find((l) => l.includes("绿茶"))?.includes(style.codeBg));
			}
		}
	}
	state.cards = false;
	bumpVersion();
	try {
		assert.ok(!renderMarkdown(md, 60, { style, math, streaming: false }).join("").includes(style.codeBg));
		assert.ok(renderMarkdown("| A | B |\n|---|---|", 40, { style, math, streaming: false }).length);
	} finally {
		state.cards = true;
		bumpVersion();
	}
});
test("Pi labels survive branch and compaction, browsing touches no session state", () => {
	const sm = SessionManager.inMemory();
	const user = (content: string) => sm.appendMessage({ role: "user", content, timestamp: 1 });
	const root = user("first");
	const other = user("side");
	sm.appendLabelChange(other, "other");
	sm.branch(root);
	const last = user("last");
	sm.appendLabelChange(root, "main");
	sm.appendCompaction("summary", last, 42);
	const leaf = sm.getLeafId(),
		before = JSON.stringify(sm.getEntries());
	const result = entries(sm, false);
	assert.deepEqual(
		result.map((e) => e.label),
		["main", "other"],
	);
	assert.ok(result[1].title.includes("其他分支"));
	assert.equal(sm.getLeafId(), leaf);
	assert.equal(JSON.stringify(sm.getEntries()), before);
	sm.appendLabelChange(root, undefined);
	assert.equal(entries(sm, false).length, 1);
});
test("clipboard paste, removal, stored content priority and reversible history hook", () => {
	const path = tmpdir() + "/pi-clipboard-11223344-1234-5678-90ab-112233445566.png";
	assert.deepEqual(clipboardPaths(path + path), [path, path]);
	assert.deepEqual(clipboardPaths(""), []);
	assert.deepEqual(editorPaths('@pic.jpg "/tmp/hello world.png"', "/tmp"), [
		"/tmp/pic.jpg",
		"/tmp/hello world.png",
	]);
	assert.deepEqual(clipboardPaths("/unrelated.png"), []);
	const pic = { type: "image", data: "test", mimeType: "image/png" };
	const message = Object.freeze({
		role: "user",
		content: Object.freeze([{ type: "text", text: path }, pic, pic]),
	});
	assert.deepEqual(pictures(message.content), { saved: [pic, pic], paths: [] });
	const calls: unknown[] = [];
	const original = (m: unknown) => calls.push(m);
	const host = {
		addMessageToChat: original,
		chatContainer: { children: [], addChild: (c: unknown) => calls.push(c) },
	};
	const undo = historyHook(host, {} as any, {} as any, { pins: false, images: true });
	host.addMessageToChat(message);
	assert.equal(calls[0], message);
	assert.equal(calls.length, 2);
	host.addMessageToChat({ ...message, role: "toolResult" });
	assert.equal(calls.length, 3);
	undo?.();
	assert.equal(host.addMessageToChat, original);
});

test("no UI or tool and context hooks in non-interactive sessions", async () => {
	const handlers: Record<string, Function[]> = {};
	const { default: skin } = await import("../index.ts");
	skin({
		registerCommand() {},
		on(event: string, handler: Function) {
			(handlers[event] ??= []).push(handler);
		},
	} as any);
	assert.deepEqual(Object.keys(handlers).sort(), ["agent_start", "session_shutdown", "session_start"]);
	for (const mode of ["rpc", "json", "print"]) {
		for (const event of ["session_start", "agent_start", "session_shutdown"]) {
			for (const cb of handlers[event]) await cb({}, { mode, hasUI: mode === "rpc" });
		}
	}
});

import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { markdownImages, readBackups } from "../src/images/sources.ts";
import { pinLine } from "../src/messages/messages.ts";

test("Only local Markdown images render, excluding code, links, paths and escaping symlinks", () => {
	const dir = mkdtempSync(join(tmpdir(), "skin-md-"));
	try {
		const pic = join(dir, "test image.png");
		writeFileSync(pic, "sample");
		symlinkSync("/etc/hosts", join(dir, "escape.png"));
		const body = [
			"![图](test%20image.png)",
			pic,
			"[plain](test%20image.png)",
			"\x60![code](test%20image.png)\x60",
			"![remote](https://example.org/a.png)",
			"![bad](escape.png)",
			"~~~",
			"![test](test%20image.png)",
			"~~~",
		].join("\n\n");
		assert.deepEqual(markdownImages(body, dir), [pic]);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
test("missing clipboard file can reuse only the exact read result", () => {
	const path = tmpdir() + "/pi-clipboard-11223344-1234-5678-90ab-112233445566.png";
	const pic = { type: "image", data: "bytes", mimeType: "image/png" };
	const messages = [
		{ role: "assistant", content: [{ type: "toolCall", name: "read", id: "read1", arguments: { path } }] },
		{ role: "toolResult", toolName: "read", toolCallId: "read1", content: [pic] },
		{ role: "toolResult", toolName: "read", toolCallId: "other", content: [{ ...pic, data: "wrong" }] },
	];
	const ctx = {
		sessionManager: { getBranch: () => messages.map((message) => ({ type: "message", message })) },
	};
	assert.equal(readBackups(ctx as any).get(path), pic);
});
test("Tidy pin keeps CJK/ANSI header width and avoids table edges", () => {
	const header = "     \x1b[35m╭────────────────── 你 13:09 ─╮\x1b[0m";
	const ctx = { ui: { theme: { fg: (_: string, s: string) => s } } } as any;
	for (const active of [true, false]) {
		const mark = pinLine(["", header], active, ctx)!;
		assert.equal(visibleWidth(mark.painted), visibleWidth(header));
		assert.equal(mark.y, 1);
		assert.ok(mark.painted.includes(active ? "⭐" : "📌"));
	}
	assert.equal(pinLine(["╭──────────┬─────────╮"], false, ctx), undefined);
});

import { createWheelZoom, placement, viewport } from "../src/images/viewer.ts";
import { PIN, STAR } from "../src/messages/messages.ts";
test("a short tidy header keeps both copy and bookmark on the right, including copied feedback", () => {
	const ctx = { ui: { theme: { fg: (_: string, s: string) => s } } } as any;
	for (const copy of ["󰆒", "", "copy"]) {
		for (const raw of [
			"       ╭─────  14:03 " + copy + " ─╮",
			"╭─ 机器人 14:03 " + copy + " ───────────╮",
			"╭─  14:03 " + copy + " ─╮",
		]) {
			for (const active of [false, true]) {
				const pin = pinLine([raw], active, ctx)!;
				assert.equal(visibleWidth(pin.painted), visibleWidth(raw));
				assert.ok(pin.painted.includes(copy + " ─ " + (active ? STAR : PIN) + " "));
				assert.equal(pin.size, 2);
				assert.ok(pin.painted.includes("14:03"));
				assert.equal(pin.x, visibleWidth(pin.painted.split(active ? STAR : PIN)[0]));
				assert.equal(pin.copyX + pin.shift, visibleWidth(raw.split(copy)[0]));
			}
		}
	}
});
test("Kitty zoom changes source bounds while preserving the original payload", () => {
	const line = "\x1b_Ga=T,f=100,c=80,r=20,i=4,m=1;source\x1b\\";
	const pic = { widthPx: 160, heightPx: 80 };
	const cell = { widthPx: 2, heightPx: 4 };
	const fit = viewport(pic, cell, 100, 49, 0);
	assert.equal(placement(line, pic, fit, 0.5, 0.5), line);
	const large = viewport(pic, cell, 100, 49, 2);
	assert.equal(large.cols, 80);
	assert.equal(large.height, 40);
	assert.match(placement(line, pic, large, 0.5, 0.5), /,x=40,y=0,w=80,h=80,i=4,m=1;source/);
	assert.match(placement(line, pic, large, 1, 0.5), /,x=80,y=0,w=80,h=80/);
	const small = viewport(pic, cell, 100, 49, 0.5);
	assert.equal(small.cols, 40);
	assert.equal(small.height, 10);
});
test("portrait and wide previews shrink to the image while reserving room for the controls", () => {
	const cell = { widthPx: 10, heightPx: 20 };
	const portrait = viewport({ widthPx: 400, heightPx: 1600 }, cell, 180, 54, 0);
	assert.equal(portrait.width, 36);
	assert.equal(portrait.height, 44);
	const screen = viewport({ widthPx: 1462, heightPx: 976 }, cell, 180, 54, 0);
	assert.equal(screen.width, screen.cols + 4);
	assert.ok(screen.width < 140);
	const icon = viewport({ widthPx: 100, heightPx: 100 }, cell, 180, 54, 0);
	assert.equal(icon.scale, 1);
});

test("wheel zoom treats Kitty single reports and Herdr triples alike, even on reversal", () => {
	for (const burst of [1, 3]) {
		const zoom = createWheelZoom();
		const fit = 0.54;
		let scale = 0;
		for (const [time, direction] of [
			[0, -1],
			[12, 1],
			[100, -1],
			[180, 1],
		]) {
			for (let i = 0; i < burst; i++) {
				const next = zoom(direction, time + i * 3, scale || fit, fit, 8);
				if (i) assert.equal(next, undefined);
				scale = next ?? scale;
			}
			assert.equal(Math.round((scale || fit) * 100), direction < 0 ? 61 : 54);
			if (direction > 0) assert.equal(scale, 0);
		}
	}
});
test("a continuous wheel gesture advances and respects zoom limits", () => {
	const zoom = createWheelZoom();
	let scale = 1;
	for (let i = 0; i < 6; i++) scale = zoom(-5, i * 40, scale, 0.5, 8)!;
	assert.ok(Math.abs(scale - 2) < 1e-8);
	assert.equal(zoom(-1, 300, 8, 0.5, 8), 8);
	assert.equal(zoom(1, 301, 0.25, 0.5, 8), 0.25);
	assert.equal(zoom(-1, 302, 0.5, 0.5, 0.5), 0);
});

test("tidy hover ends at the clipboard and the pin separator inherits the border color", () => {
	const ctx = {} as any;
	for (const [lead, tail] of [
		[1, 1],
		[5, 1],
		[1, 32],
	]) {
		for (const copy of ["󰆒", ""]) {
			const frame = (text: string) => "\x1b[35m" + text + "\x1b[39m";
			const line =
				frame("╭" + "─".repeat(lead) + " ") +
				" 14:03 " +
				"\x1b[48;5;55m\x1b[1m\x1b[36m" +
				copy +
				"\x1b[39m\x1b[22m\x1b[49m" +
				frame(" " + "─".repeat(tail) + "╮");
			for (const active of [true, false]) {
				const pin = pinLine([line], active, ctx)!;
				const symbol = active ? STAR : PIN;
				assert.ok(pin.painted.includes(copy + "\x1b[39m\x1b[22m\x1b[49m\x1b[35m ─ " + symbol));
				assert.equal(visibleWidth(pin.painted), visibleWidth(line));
				assert.equal(pin.x, pin.copyX + pin.copyWidth + 3);
			}
		}
	}
});

test("right aligned tidy pin preserves the terminal corner and its original reset", () => {
	const raw =
		" ".repeat(44) +
		"\x1b[38;2;235;195;210m╭───────────── \x1b[39m 13:27 󰆒\x1b[38;2;235;195;210m ─╮\x1b[39m";
	for (const active of [false, true]) {
		const mark = pinLine([raw], active, {} as any)!;
		assert.ok(mark.painted.endsWith((active ? STAR : PIN) + " ─╮\x1b[39m"));
		assert.equal(visibleWidth(mark.painted), visibleWidth(raw));
	}
});

test("editing a bookmark never dispatches list deletion", async () => {
	const { bookmarks } = await import("../src/messages/bookmarks.ts");
	let open: any, panel: any;
	const calls: unknown[] = [];
	bookmarks({
		registerCommand(name: string, c: any) {
			if (name === "bookmarks") open = c.handler;
		},
		setLabel(...args: unknown[]) {
			calls.push(args);
		},
	} as any);
	await open("", {
		mode: "tui",
		hasUI: true,
		sessionManager: {
			getBranch: () => [],
			getEntries: () => [
				{ type: "message", message: { role: "user", content: "demo" }, id: "x", timestamp: 0 },
			],
			getLabel: () => "demo",
		},
		ui: {
			custom(factory: Function) {
				panel = factory({ requestRender() {} }, {}, null, () => {});
			},
		},
	});
	panel.handleInput("\x05");
	panel.handleInput("\x04");
	assert.equal(calls.length, 0);
	panel.handleInput("\x1b");
	panel.handleInput("\x04");
	assert.deepEqual(calls, [["x", undefined]]);
});

test("plain file completions keep literal @ signs and Unicode spaces in Pi 1.11", () => {
	assert.deepEqual(
		editorPaths('plot.png @fig/a.jpg "图　表/one two.png" https://example.org/a.png', "/tmp", true),
		["/tmp/plot.png", "/tmp/@fig/a.jpg", "/tmp/图　表/one two.png"],
	);
	assert.deepEqual(editorPaths("@plot.png", "/tmp"), ["/tmp/plot.png"]);
});

test("assistant links use the host resolver and honor the link target setting", () => {
	const resolveLink = (href: string) => (href === "file.ts" ? "file:///project/file.ts" : undefined);
	for (const [hyperlinks, showLinkUrls] of [
		[true, false],
		[true, true],
		[false, false],
	]) {
		const linkStyle = {
			...style,
			key: `links-${hyperlinks}-${showLinkUrls}`,
			resolveLink,
			hyperlinks,
			showLinkUrls,
		};
		const lines = renderMarkdown("[src](file.ts) [missing](none.ts)", 90, {
			style: linkStyle,
			math,
			streaming: false,
		});
		const rendered = lines.join("");
		assert.equal(rendered.includes("file:///project/file.ts"), hyperlinks);
		assert.equal(rendered.includes("(file.ts)"), !hyperlinks || showLinkUrls);
		assert.match(rendered, /missing \(none\.ts\)/);
		assert.ok(!rendered.includes("]8;;none.ts"));
	}
});
