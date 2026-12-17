import { compatible } from "../integrations/pi.ts";
import { background } from "../ui/picker.ts";
import { prefs, tr } from "../settings/preferences.ts";
import {
	InteractiveMode,
	UserMessageComponent,
	AssistantMessageComponent,
	type ExtensionAPI,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
	visibleWidth,
	sliceByColumn,
	Input,
	matchesKey,
	truncateToWidth,
	stripTerminalSequences,
	getCapabilities,
	type TuiMouseEvent,
} from "@earendil-works/pi-tui";
import { formulaAt } from "../../render/src/pi/copy.ts";
import { PLACEHOLDER } from "../../render/src/pi/kitty.ts";
import { gallery } from "../images/images.ts";
import { messageSources } from "../images/sources.ts";
import { zoom } from "../images/viewer.ts";
import { state } from "../../render/src/core/state.ts";

type Features = { pins: boolean; images: boolean; right?: boolean };
type MessageView = {
	render: (width: number) => readonly string[];
	handleMouse?: any;
	lastMessage?: any;
	isStreaming?: boolean;
	messageId?: string;
};
export const PIN = "📌",
	STAR = "⭐";
export function pinLine(lines: readonly string[], active: boolean, _ctx?: ExtensionContext) {
	const glyph = active ? STAR : PIN;
	const size = visibleWidth(glyph);
	const gap = " ─ ";
	const extra = visibleWidth(gap) + size;
	for (let y = 0; y < Math.min(lines.length, 12); y++) {
		const line = lines[y];
		if (!line.includes("╭") || !line.includes("╮") || line.includes("┬")) continue;
		const text = stripTerminalSequences(line);
		const frame = /^(\s*╭)(─*)(.*?)(─*)╮\s*$/.exec(text);
		if (!frame) continue;
		const copy = /(?:\u{f0192}|\uf00c|copied|copy)(?=\s*─*╮)/iu.exec(text);
		const tail = frame[4].length;
		const lead = frame[2].length;
		const original = copy ? visibleWidth(text.slice(0, copy.index)) : -1;
		const end = copy
			? original + visibleWidth(copy[0])
			: visibleWidth(text.slice(0, text.lastIndexOf("╮"))) - tail;
		const width = visibleWidth(text);
		// Prefer the rule after copy. A right-aligned label instead borrows cells from the left rule.
		const left = visibleWidth(frame[1]);
		const keepRule = original - left + tail - extra >= 7;
		const right = Math.min(extra, Math.max(0, tail - (keepRule ? 1 : 0)));
		const shift = extra - right;
		if (copy && tail && end + right + 1 < width) {
			// Keep tidy’s original " ─" after the chip. Cutting at the glyph alone
			// loses its background reset and paints the whole bookmark as hovered.
			const prefixEnd = end + 2;
			let prefix = sliceByColumn(line, 0, prefixEnd, true);
			if (shift) {
				if (lead >= shift) prefix = prefix.replace("─".repeat(shift), "");
				else {
					// When the label fills the frame, keep the time and both controls.
					const room = original - shift - left;
					if (room < 0) continue;
					const keep = /\d{2}:\d{2} $/.test(text.slice(0, copy.index)) && room >= 6 ? 6 : 0;
					prefix =
						sliceByColumn(line, 0, left, true) +
						"─".repeat(room - keep) +
						sliceByColumn(line, original - keep, prefixEnd - original + keep, true);
				}
			}
			// Keep the original terminal suffix verbatim. Column slicing replays label
			// styles before the corner and drops trailing ANSI resets at the edge.
			const corner = line.lastIndexOf("╮");
			const suffix = line.slice(corner - tail);
			const rest = suffix.startsWith("─".repeat(tail) + "╮")
				? suffix.slice(right)
				: sliceByColumn(line, end + right + 1, width - end - right, true);
			const painted = prefix + " " + glyph + " " + rest;
			if (visibleWidth(painted) === width)
				return {
					painted,
					x: end - shift + gap.length,
					y,
					size,
					copyX: original - shift,
					copyWidth: end - original,
					shift,
				};
		}
		const run = /─{4,}/.exec(line);
		if (!run) continue;
		const at = run.index + 1;
		return {
			x: visibleWidth(line.slice(0, at)),
			y,
			size,
			painted: line.slice(0, at) + glyph + line.slice(at + size),
			copyX: -1,
			copyWidth: 0,
			shift: 0,
		};
	}
}

async function editPin(ctx: ExtensionContext, label: string) {
	return ctx.ui.custom<string | undefined>(
		(tui, theme, _, done) => {
			const input = new Input({ prompt: "  " });
			input.setValue(label);
			input.focused = true;
			const save = () => {
				if (input.getValue().trim()) done(input.getValue().trim());
			};
			return {
				invalidate() {
					input.invalidate();
				},
				render(w) {
					const edge = theme.fg("borderMuted", "─".repeat(w));
					return [
						theme.fg("warning", "  " + STAR + "  ") + theme.bold(tr("编辑书签", "Edit bookmark")),
						edge,
						...input.render(w),
						edge,
						theme.fg("accent", tr("  [保存]", "  [Save]")) +
							"  " +
							theme.fg("error", tr("[移除]", "[Remove]")) +
							"  " +
							theme.fg("muted", tr("[取消]", "[Cancel]")),
					].map((l) => {
						const line = truncateToWidth(l, w);
						return background(theme, line + " ".repeat(Math.max(0, w - visibleWidth(line))));
					});
				},
				handleInput(key) {
					if (matchesKey(key, "escape")) return done(undefined);
					if (matchesKey(key, "enter")) return save();

					input.handleInput(key);
					tui.requestRender();
				},
				handleMouse(e: TuiMouseEvent) {
					if (e.y === 2) return input.handleMouse(e);
					if (e.type !== "click" || e.button !== "left" || e.y !== 4) return;
					if (e.x >= 2 && e.x < 8) save();
					else if (e.x >= 10 && e.x < 10 + visibleWidth(tr("[移除]", "[Remove]"))) done("");
					else if (
						e.x >= 12 + visibleWidth(tr("[移除]", "[Remove]")) &&
						e.x < 12 + visibleWidth(tr("[移除][取消]", "[Remove][Cancel]"))
					)
						done(undefined);
					return { handled: true };
				},
			};
		},
		{
			overlay: true,
			overlayOptions: () => ({ width: Math.min(48, Math.max(1, process.stdout.columns - 2 || 48)) }),
		},
	);
}

function findId(ctx: ExtensionContext, message: any, id?: string) {
	const sm = ctx.sessionManager;
	if (id && sm.getEntry(id)?.type === "message") return id;
	if (!message?.timestamp) return;
	const found = sm
		.getBranch()
		.filter(
			(e) =>
				e.type === "message" && e.message.role === message.role && e.message.timestamp === message.timestamp,
		);
	if (found.length === 1) return found[0].id;
	return found.find((e) => e.type === "message" && e.message === message)?.id;
}

const ids = new WeakMap<object, string>();

// The fullscreen primary ScrollView contains the document (header, resources, chat).
// Use only the current render's actual row heights. Never navigate the session.
export function scrollToMessage(tui: any, id: string) {
	if (!compatible || tui.mode !== "fullscreen") return false;
	const viewport = tui.getPrimaryScrollView?.();
	const doc = tui.children?.[0];
	if (!viewport?.scrollTo || viewport.child !== doc) return false;
	let row = 0;
	for (const [i, block] of (doc?.childLines?.children ?? []).entries()) {
		const layout = block.childLines;
		let y = row;
		for (const [j, v] of (layout?.children ?? []).entries()) {
			const rows = layout.parts[j].length;
			if (rows && (ids.get(v) === id || v.messageId === id)) {
				viewport.scrollTo(Math.max(0, y - 1), { disableFollow: true });
				tui.requestRender();
				return true;
			}
			y += rows;
		}
		row += doc.childLines.parts[i].length;
	}
	return false;
}

export function decorate(
	view: MessageView,
	source: any,
	ctx: ExtensionContext,
	pi: ExtensionAPI,
	features: Features,
	active: () => boolean,
) {
	const base = view.render;
	let id: string | undefined;
	let images: ReturnType<typeof gallery>,
		last: any,
		version = -1,
		bodyHeight = 0,
		pin: ReturnType<typeof pinLine>;
	let ownMouse: any;
	let formulaLines: readonly string[] | undefined;
	let imageRow = 0,
		imageRows = 0,
		imageX = 0;
	view.render = function (width) {
		const lines = base.call(this, width);
		pin = undefined;
		formulaLines = undefined;
		bodyHeight = lines.length;
		imageRows = 0;
		imageX = 0;
		if (!active() || !lines.length || this.isStreaming) return lines;
		const message = this.lastMessage ?? source;
		if (
			!message ||
			(message.role === "assistant" && !message.content.some((p: any) => p.type === "text" && p.text.trim()))
		)
			return lines;
		if (features.pins) {
			id ??= findId(ctx, message, this.messageId);
			if (id) ids.set(this, id);
			if (id && prefs.showPins) pin = pinLine(lines, !!ctx.sessionManager.getLabel(id), ctx);
		}
		if (
			features.images &&
			(last !== message || version !== state.version) &&
			(message.role === "user" || getCapabilities().images)
		) {
			last = message;
			version = state.version;
			images = gallery(messageSources(message, ctx.cwd), ctx, message.role === "assistant");
		}
		if (features.images && message.role === "assistant" && lines.some((l) => l.includes(PLACEHOLDER)))
			formulaLines = lines;
		if (!images && !pin && !formulaLines) return lines;
		const result = [...lines];
		if (pin) result[pin.y] = pin.painted;
		if (images) {
			const user = message.role === "user";
			const border = user ? lines.find((l) => l.includes("╭") && l.includes("╮")) : undefined;
			const right =
				user &&
				(border && visibleWidth(stripTerminalSequences(border).trim()) < width
					? visibleWidth(border.split("╭")[0]) > 0
					: !!features.right);

			// A single standalone Markdown image fits beneath its caption. Keep multi-image
			// groups below the message when their textual anchors would be ambiguous.
			const captions: number[] = [];
			if (!user && width >= 12)
				lines.forEach((line, i) => {
					if (/^\s*│?\s*\[image: [^\]]*\]\s*│?\s*$/.test(stripTerminalSequences(line))) captions.push(i);
				});
			const at = captions.length === 1 && images.count === 1 ? captions[0] : -1;
			const framed = at >= 0 && /^│.*│$/.test(stripTerminalSequences(lines[at]));
			imageRow = at < 0 ? bodyHeight : at + 1;
			imageX = framed ? 2 : 0;
			const rows = images.render(Math.max(1, width - 2 * imageX), right);
			imageRows = rows.length;
			if (framed) {
				const edge = ctx.ui.theme.fg("borderMuted", "│");
				for (let i = 0; i < rows.length; i++)
					rows[i] = edge + " " + rows[i] + " ".repeat(Math.max(0, width - 3 - visibleWidth(rows[i]))) + edge;
			}
			result.splice(imageRow, 0, ...rows);
		}
		// Tidy installs its final-reply mouse handler lazily. Preserve its hook marker and original hit areas.
		if (this.handleMouse !== ownMouse || !ownMouse) {
			const mouse = this.handleMouse;
			ownMouse = Object.assign(function (this: MessageView, e: TuiMouseEvent) {
				if (active()) {
					if (imageRows && images) {
						if (e.y >= imageRow && e.y < imageRow + imageRows)
							return images.handleMouse({ ...e, x: e.x - imageX, y: e.y - imageRow });
						if (e.y >= imageRow + imageRows) e = { ...e, y: e.y - imageRows, height: bodyHeight };
					}
					if (formulaLines && e.type === "click" && e.button === "left" && !e.shift && !e.alt && !e.ctrl) {
						const data = formulaAt(formulaLines[e.y] ?? "", e.x);
						if (data) {
							void zoom(ctx, [{ data, mimeType: "image/png" }]);
							return { handled: true, render: true };
						}
					}
					if (
						pin &&
						id &&
						e.y === pin.y &&
						e.x >= pin.x &&
						e.x < pin.x + pin.size &&
						e.type === "click" &&
						e.button === "left" &&
						!e.shift &&
						!e.ctrl &&
						!e.alt
					) {
						const label = ctx.sessionManager.getLabel(id);
						if (label) {
							const target = id;
							void editPin(ctx, label).then((value) => {
								if (active() && value !== undefined && ctx.sessionManager.getLabel(target) === label)
									pi.setLabel(target, value.trim() || undefined);
							});
						} else {
							const content =
								typeof message.content === "string"
									? message.content
									: message.content
											.filter((p: any) => p.type === "text")
											.map((p: any) => p.text)
											.join(" ");
							pi.setLabel(
								id,
								[
									...content
										.replace(/\/tmp\/pi-clipboard-[a-f0-9-]+\.\w+/gi, tr("图片", "Image"))
										.replace(/\s+/g, " ")
										.trim(),
								]
									.slice(0, 24)
									.join("") || tr("图片", "Image"),
							);
						}
						return { handled: true, render: true };
					}
				}
				if (active() && pin && e.y === pin.y && pin.shift) {
					if (e.x >= pin.copyX && e.x < pin.copyX + pin.copyWidth) e = { ...e, x: e.x + pin.shift };
					else if (e.x >= pin.copyX + pin.shift && e.x < pin.copyX + pin.shift + pin.copyWidth) {
						// A move over the old chip position must also clear tidy's hover.
						if (e.type !== "move") return;
						e = { ...e, x: pin.copyX - 1 };
					}
				}
				return mouse?.call(this, e);
			}, mouse);
			this.handleMouse = ownMouse;
		}
		return result;
	};
}

// Decorate only the original message instances. Tool rows, folding, and the chat container remain Pi's.
export function historyHook(proto: any, ctx: ExtensionContext, pi: ExtensionAPI, features: Features) {
	const add = proto?.addMessageToChat,
		handle = proto?.handleEvent;
	if (typeof add !== "function") return;
	let enabled = true;
	const active = () => enabled;
	function wrapped(this: any, message: any, ...args: any[]) {
		const chat = this.chatContainer,
			before = chat?.children?.length ?? 0;
		const result = add.call(this, message, ...args);
		if (!enabled || !chat || !["user", "assistant"].includes(message?.role)) return result;
		const view = chat.children
			.slice(before)
			.findLast((v: any) => v instanceof UserMessageComponent || v instanceof AssistantMessageComponent);
		if (view) decorate(view, message, ctx, pi, features, active);
		else if (features.images && message.role === "user") {
			const pictures = gallery(messageSources(message, ctx.cwd), ctx);
			if (pictures) chat.addChild(pictures);
		}
		return result;
	}
	async function live(this: any, event: any, ...args: any[]) {
		const result = await handle.call(this, event, ...args);
		if (
			enabled &&
			event.type === "message_start" &&
			event.message?.role === "assistant" &&
			this.streamingComponent
		)
			decorate(this.streamingComponent, event.message, ctx, pi, features, active);
		return result;
	}
	proto.addMessageToChat = wrapped;
	if (typeof handle === "function") proto.handleEvent = live;
	return () => {
		enabled = false;
		if (proto.addMessageToChat === wrapped) proto.addMessageToChat = add;
		if (proto.handleEvent === live) proto.handleEvent = handle;
	};
}

export function installMessages(pi: ExtensionAPI, features: Features) {
	let undo: (() => void) | undefined;
	pi.on("session_start", (event, ctx) => {
		if (ctx.mode !== "tui" || !ctx.hasUI || !compatible) return;
		undo?.();
		const uninstall = historyHook(InteractiveMode?.prototype, ctx, pi, features);
		let active = true;
		undo = () => {
			active = false;
			uninstall?.();
		};
		// Pi rebuilds the transcript BEFORE session_start on /reload.
		if (event.reason === "reload") {
			const probe = "pi-skin:restore";
			ctx.ui.setWidget(probe, (tui: any) => {
				for (const block of tui.children?.[0]?.children ?? []) {
					for (const v of block.children ?? []) {
						if (!(v instanceof UserMessageComponent || v instanceof AssistantMessageComponent)) continue;
						const id = (v as any).messageId;
						const entry = id && ctx.sessionManager.getEntry(id);
						if (entry?.type === "message")
							decorate(v as unknown as MessageView, entry.message, ctx, pi, features, () => active);
					}
				}
				return { render: () => [], invalidate() {} };
			});
			ctx.ui.setWidget(probe, undefined);
		}
	});
	pi.on("session_shutdown", () => {
		undo?.();
		undo = undefined;
	});
}
