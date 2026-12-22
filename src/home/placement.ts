import type { ExtensionContext, Theme } from "@earendil-works/pi-coding-agent";
import { matchesKey, visibleWidth, truncateToWidth } from "@earendil-works/pi-tui";
import type { Hit } from "./landing.ts";
import { showPanel } from "../ui/picker.ts";
import {
	homeNav,
	type HomeNav,
	placement,
	placementDefaults,
	prefs,
	savePreferences,
	tr,
	type Placement,
} from "../settings/preferences.ts";

type Preview = (
	width: number,
	height: number,
	position: Placement,
) => { lines: string[]; hits: Hit[]; offset?: { x: number; y: number } };

export async function adjustPortrait(ctx: ExtensionContext, preview: Preview) {
	let draft = placement(prefs);
	let shown: { x: number; y: number } | undefined;
	await showPanel<void>(
		ctx,
		false,
		(_, theme) => {
			function act(key: string, end: () => void) {
				const p = draft;
				// On a narrow screen, move from the visible position rather
				// than accumulating invisible steps beyond the menu edge.
				if (shown && (key === "left" || key === "right")) p.portraitX = shown.x;
				if (shown && (key === "up" || key === "down")) p.portraitY = shown.y;
				switch (key) {
					case "save":
						savePreferences(draft);
						return end();
					case "cancel":
						return end();
					case "reset":
						draft = { ...placementDefaults };
						return;
					case "+":
						p.portraitScale += 10;
						break;
					case "-":
						p.portraitScale -= 10;
						break;
					case "left":
						p.portraitX--;
						break;
					case "right":
						p.portraitX++;
						break;
					case "up":
						p.portraitY--;
						break;
					case "down":
						p.portraitY++;
						break;
				}
				draft = placement(p);
			}
			return {
				click: act,
				input(data, end) {
					if (matchesKey(data, "escape")) return end();
					if (matchesKey(data, "enter")) return act("save", end);
					for (const key of ["left", "right", "up", "down"] as const)
						if (matchesKey(data, key)) return act(key, end);
					if (matchesKey(data, "0")) act("reset", end);
					else if (matchesKey(data, "=") || data === "+" || matchesKey(data, "shift+=")) act("+", end);
					else if (matchesKey(data, "-")) act("-", end);
				},
				render(width, height, hover) {
					// The overlay reserves seven terminal rows. Reuse the actual landing
					// dimensions, with the last two spare rows for the controls.
					const view = preview(width, height + 7, draft);
					shown = view.offset;
					const hits: Hit[] = [];
					const full = width >= 68;
					const buttons = [
						["-", "−"],
						["", draft.portraitScale + "%"],
						["+", "+"],
						["left", "←"],
						["", String(shown?.x ?? draft.portraitX)],
						["right", "→"],
						["up", "↑"],
						["", String(shown?.y ?? draft.portraitY)],
						["down", "↓"],
						["reset", full ? tr("重置", "Reset") : "↺"],
						["cancel", full ? tr("取消", "Cancel") : "×"],
						["save", full ? tr("保存", "Save") : "✓"],
					];
					const lines = view.lines.slice(0, Math.max(0, height - 2));
					if (!view.hits.some((h) => h.key === "art"))
						lines.splice(
							0,
							lines.length,
							truncateToWidth(tr("请放大窗口以预览立绘", "Enlarge the window to preview"), width),
						);
					const pad = width >= 52 ? " " : "";
					let x = 0,
						row = "";
					const total = buttons.reduce((s, [, l]) => s + visibleWidth(l) + pad.length * 2 + 1, -1);
					if (total <= width) x = Math.floor((width - total) / 2);
					row = " ".repeat(x);
					while (lines.length < height - 2) lines.push("");
					for (const [key, label] of buttons) {
						const text = pad + label + pad,
							n = visibleWidth(text);
						if (x + n > width) {
							lines.push(row);
							row = "";
							x = 0;
						}
						if (key) hits.push({ key, x, y: lines.length, width: n, height: 1 });
						row +=
							(key === hover && key
								? theme.bold(theme.fg("syntaxVariable", text))
								: theme.fg(key ? "accent" : "text", text)) + " ";
						x += n + 1;
					}
					lines.push(row.trimEnd());
					return { lines, hits };
				},
			};
		},
		() => Infinity,
	);
}

type NavView = Pick<ReturnType<typeof import("./landing.ts").landing>, "lines" | "hits" | "nav" | "room">;
type Button = [key: string, label: string, selected?: boolean];

// Keep labels and click targets on the same cell grid, even for CJK labels.
function controlLine(theme: Theme, width: number, y: number, hover: string, hits: Hit[], buttons: Button[]) {
	const used = buttons.reduce((n, b) => n + visibleWidth(b[1]), 0);
	const sep = Math.min(3, Math.max(0, Math.floor((width - used) / (buttons.length - 1))));
	let x = Math.max(0, Math.floor((width - used - sep * (buttons.length - 1)) / 2));
	let row = " ".repeat(x);
	for (const [key, label, selected] of buttons) {
		const size = visibleWidth(label);
		const pad = Math.min(x, width - x - size, Math.floor((sep - 1) / 2));
		if (key && pad >= 0) hits.push({ key, x: x - pad, y, width: size + pad * 2, height: 1 });
		const ink = hover === key && key ? "syntaxVariable" : selected ? "accent" : key ? "text" : "muted";
		row += theme.fg(ink, selected || (key === hover && key) ? theme.bold(label) : label) + " ".repeat(sep);
		x += size + sep;
	}
	return row.trimEnd();
}

export async function adjustNav(
	ctx: ExtensionContext,
	preview: (w: number, h: number, nav: HomeNav) => NavView,
) {
	let draft = homeNav(prefs.homeNav),
		shown = draft;
	let room: NavView["room"] | undefined;
	const targets = ["both", "logo", "menu", "gap"] as const;
	let target: (typeof targets)[number] = "both";
	// The last control changes every interval except the logo gap.
	const all = draft.gaps.length;
	let gap = 0;
	await showPanel<void>(
		ctx,
		false,
		(_, theme) => {
			function act(key: string, end: () => void) {
				if (key === "save") {
					savePreferences({ homeNav: draft });
					return end();
				}
				if (key === "cancel") return end();
				if (key === "reset") {
					draft = homeNav();
					shown = draft;
					return;
				}
				const mode = targets.find((t) => t === key);
				if (mode) {
					target = mode;
					return;
				}
				if (key.startsWith("gap:")) {
					gap = Number(key.slice(4));
					target = "gap";
					return;
				}
				if (room && target !== "gap") {
					if (target === "both" && (key === "left" || key === "right") && !room[key]) return;
					if (key === "up" && target !== "menu" && !room.up) return;
					if (key === "down" && target !== "logo" && !room.down) return;
					if (target === "menu" && key === "up" && !shown.gaps[0]) return;
				}
				const delta = key === "left" || key === "up" || key === "-" ? -1 : 1;
				const horizontal = key === "left" || key === "right";
				if (target === "gap") {
					if (horizontal) {
						gap = (gap + delta + all + 1) % (all + 1);
						return;
					}
					if (gap === all) draft.gaps.fill(shown.gaps[1] + delta, 1);
					else draft.gaps[gap] = shown.gaps[gap] + delta;
				} else if (horizontal) {
					if (target !== "menu") draft.logoX = shown.logoX + delta;
					if (target !== "logo") draft.menuX = shown.menuX + delta;
				} else if (target === "menu") {
					draft.gaps[0] = shown.gaps[0] + delta;
				} else {
					// Moving just the logo changes the first gap by the opposite amount.
					if (target === "logo") {
						if (shown.gaps[0] - delta < 0 || shown.gaps[0] - delta > 16) return;
						draft.gaps[0] = shown.gaps[0] - delta;
					}
					draft.logoY = shown.logoY + delta;
				}
				draft = homeNav(draft);
			}
			return {
				click: act,
				input(data, end) {
					if (matchesKey(data, "escape")) return end();
					if (matchesKey(data, "enter")) return act("save", end);
					if (matchesKey(data, "0")) return act("reset", end);
					if (matchesKey(data, "tab") || matchesKey(data, "shift+tab")) {
						target = targets[(targets.indexOf(target) + (matchesKey(data, "tab") ? 1 : 3)) % 4];
						return;
					}
					for (const k of ["left", "right", "up", "down"] as const)
						if (matchesKey(data, k)) return act(k, end);
					if (target === "gap") {
						if (data === "+" || matchesKey(data, "=") || matchesKey(data, "shift+=")) act("+", end);
						if (matchesKey(data, "-")) act("-", end);
					}
				},
				render(width, height, hover) {
					const view = preview(width, height + 7, draft);
					shown = view.nav;
					room = view.room;
					const lines = view.lines.slice(0, Math.max(0, height - 2));
					while (lines.length < height - 2) lines.push("");
					const hits: Hit[] = [];
					let item = 0;
					for (const hit of view.hits) {
						if (hit.key === "logo") hits.push({ ...hit, key: "logo" });
						else if (hit.key !== "motto" && hit.key !== "art")
							hits.push({ ...hit, key: target === "gap" ? "gap:" + item++ : "menu" });
					}
					const compact = width < 56;
					const names =
						width < 30
							? ["⇆", "Pi", "☰", "↕"]
							: compact
								? [tr("组", "All"), "Pi", tr("菜单", "Menu"), tr("间距", "Gap")]
								: [tr("整组", "Group"), "Logo", tr("菜单", "Menu"), tr("间距", "Spacing")];
					const tabs: Button[] = targets.map((k, i) => [
						k,
						(target === k ? "›" : " ") + names[i],
						target === k,
					]);
					tabs.push(
						["reset", compact ? "↺" : tr("重置", "Reset")],
						["cancel", compact ? "×" : tr("取消", "Cancel")],
						["save", compact ? "✓" : tr("保存", "Save")],
					);
					const buttons: Button[] = [];
					if (target === "gap") {
						const labels =
							width < 42
								? ["Pi", "1", "2", "3", "4", "*"]
								: compact
									? ["Pi", "1–2", "2–3", "3–4", "4–5", tr("全", "All")]
									: ["Logo↕", "1–2", "2–3", "3–4", "4–5", tr("全部入口", "All items")];
						labels.forEach((label, i) =>
							buttons.push(["gap:" + i, (gap === i ? "›" : " ") + label, gap === i]),
						);
						const value =
							gap < all ? shown.gaps[gap] : new Set(shown.gaps.slice(1)).size === 1 ? shown.gaps[1] : "…";
						buttons.push(["-", "−"], ["", String(value) + (compact ? "" : tr(" 行", " rows"))], ["+", "+"]);
					} else {
						const x = target === "menu" ? shown.menuX : shown.logoX;
						const y = target === "menu" ? shown.gaps[0] : shown.logoY;
						buttons.push(
							["left", "←"],
							["", "X " + x],
							["right", "→"],
							["up", "↑"],
							["", (target === "menu" ? (compact ? "↕ " : tr("距 Logo ", "Gap ")) : "Y ") + y],
							["down", "↓"],
						);
					}
					for (const row of [tabs, buttons])
						lines.push(controlLine(theme, width, lines.length, hover, hits, row));
					return { lines, hits };
				},
			};
		},
		() => Infinity,
	);
}
