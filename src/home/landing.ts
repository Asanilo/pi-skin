import { title, homeNav, type HomeNav } from "../settings/preferences.ts";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth, type TerminalColors } from "@earendil-works/pi-tui";
import { pixelLogo } from "./logo.ts";

export const icons: Record<string, string> = {
	Resume: "",
	Skills: "",
	Extensions: "",
	Exit: "",
	Settings: "",
	Commands: "",
	Models: "",
	Prompts: "",
};
export type Hit = { key: string; x: number; y: number; width: number; height: number };
export function hitAt(hits: Hit[], x: number, y: number) {
	return hits.find((h) => x >= h.x && x < h.x + h.width && y >= h.y && y < h.y + h.height)?.key;
}

export function landing(
	theme: Theme,
	opts: {
		width: number;
		height: number;
		fresh: boolean;
		slots: string[];
		signature: string;
		color: "accent" | "success" | "warning";
		frame: number;
		terminal?: TerminalColors;
		hover?: string;
		active?: string;
		localize?: boolean;
		updates?: number;
		unread?: boolean;
		nav?: HomeNav;
		art?: {
			lines: readonly string[];
			width: number;
			image: boolean;
			interactive?: boolean;
			stacked?: boolean;
			offset?: { x: number; y: number };
		};
	},
) {
	const { width, height, fresh, slots, color, hover } = opts;
	const tiny = height < 18 || width < 18;
	const spacious = height >= 24 && width >= 36;
	const scale = spacious ? (height >= 40 && width >= 92 ? 4 : 3) : 2;
	const art = opts.art;
	const gap = spacious ? 5 : 3;
	const space = art && !art.stacked ? width - art.width - gap - 2 : width;
	const maxWidth = space >= 14 ? space : width;
	const logo = tiny
		? [theme.fg(color, "Pi")]
		: pixelLogo(theme, color, opts.frame, scale, maxWidth, opts.terminal);
	const nav = opts.nav ?? homeNav();
	// Keep the anchor stable while adjusting gaps, even when the portrait is shorter.
	const menuHeight = logo.length + slots.length + (spacious ? slots.length + 1 : 1);
	const menuWidth = Math.min(width, Math.max(visibleWidth(logo[0]), 14));
	const beside = art && !art.stacked && width >= art.width + gap + menuWidth + 2;
	const stack = art && !beside && height >= art.lines.length + menuHeight + 11;
	const show = art && (beside || stack);
	const artHeight = show ? art.lines.length : 0;
	const groupWidth = menuWidth + (beside ? art.width + gap : 0);
	const blockHeight = stack ? artHeight + 1 + menuHeight : Math.max(artHeight, menuHeight);
	const top = fresh ? Math.max(0, Math.floor((height - blockHeight - 9) / 2)) : 0;
	const left = Math.max(0, Math.floor((width - groupWidth) / 2));
	const menuX = left + groupWidth - menuWidth;
	const baseLogoX = menuX + Math.floor((menuWidth - visibleWidth(logo[0])) / 2);
	const baseEntryX = menuX + Math.floor((menuWidth - Math.min(menuWidth, 14)) / 2);
	const anchorY = top + (stack ? artHeight + 1 : Math.floor((blockHeight - menuHeight) / 2));
	const baseX = beside ? left : Math.max(0, Math.floor((width - (art?.width ?? 0)) / 2));
	const baseY = top + (stack ? 0 : Math.floor((blockHeight - artHeight) / 2));
	// Keep the menu fixed. Only use free cells, including the gap before the logo.
	const maxX = (beside ? menuX - 1 : width) - (art?.width ?? 0);
	const maxY = stack ? baseY : Math.max(baseY, height - artHeight - 11);
	const artX = Math.max(0, Math.min(maxX, baseX + (art?.offset?.x ?? 0)));
	const artY = Math.max(0, Math.min(maxY, baseY + (art?.offset?.y ?? 0)));
	const minX = beside ? artX + art.width + 1 : 0;
	const logoWidth = visibleWidth(logo[0]);
	const entries = slots.map((key) => {
		const selected = hover === key || opts.active === key;
		const label =
			theme.fg(selected ? color : "text", opts.localize ? title(key) : key) +
			(key === "Extensions" && opts.unread ? theme.fg("accent", " ●") : "") +
			(key === "Extensions" && opts.updates ? theme.fg("warning", " ↑" + opts.updates) : "");
		const icon = theme.fg(selected ? color : "muted", icons[key]);
		return (tiny ? "" : icon + "  ") + (hover === key ? theme.bold(label) : label);
	});
	const entryWidth = Math.min(width - minX, Math.max(14, ...entries.map((s) => visibleWidth(s))));
	const logoX = Math.max(minX, Math.min(width - logoWidth, baseLogoX + nav.logoX));
	const entryX = Math.max(minX, Math.min(width - entryWidth, baseEntryX + nav.menuX));
	const minY = stack ? artY + artHeight + 1 : 0;
	const contentHeight = logo.length + slots.length;
	const bottom = Math.max(minY + contentHeight, height - 9 - (opts.signature ? (spacious ? 2 : 1) : 0));
	const gaps = slots.map((_, i) => (!opts.nav && !spacious ? (i === 0 ? 1 : 0) : (nav.gaps[i] ?? 1)));
	// Collapse the largest gaps first on short terminals without rewriting preferences.
	let extra = gaps.reduce((sum, n) => sum + n, 0);
	while (extra > bottom - minY - contentHeight) {
		gaps[gaps.indexOf(Math.max(...gaps))]--;
		extra--;
	}
	const startY = Math.max(minY, Math.min(bottom - contentHeight - extra, anchorY + nav.logoY));
	const room = {
		left: Math.min(logoX, entryX) - minX,
		right: width - Math.max(logoX + logoWidth, entryX + entryWidth),
		up: startY - minY,
		down: bottom - startY - contentHeight - extra,
	};
	const lines: string[] = Array(Math.max(show ? artY + artHeight : 0, startY + contentHeight + extra)).fill(
		"",
	);
	const hits: Hit[] = [];
	if (show) {
		art.lines.forEach((row, i) => {
			lines[artY + i] = " ".repeat(artX) + row;
		});
		if (art.image || art.interactive)
			hits.push({ key: "art", x: artX, y: artY, width: art.width, height: artHeight });
	}
	function place(x: number, y: number, text: string) {
		// Kitty C=1 leaves the cursor at artX. Character art advances by its actual width.
		const cursor = show && y >= artY && y < artY + artHeight ? artX + (art.image ? 0 : art.width) : 0;
		lines[y] += " ".repeat(Math.max(0, x - cursor)) + truncateToWidth(text, Math.max(0, width - x));
	}
	logo.forEach((row, i) => place(logoX, startY + i, row));
	hits.push({ key: "logo", x: logoX, y: startY, width: visibleWidth(logo[0]), height: logo.length });
	let nextY = startY + logo.length;
	slots.forEach((key, i) => {
		const y = nextY + gaps[i];
		nextY = y + 1;
		place(entryX, y, entries[i]);
		hits.push({ key, x: entryX, y, width: entryWidth, height: 1 });
	});
	const motto = truncateToWidth(opts.signature, beside ? art.width : width);
	if (motto) {
		const x = Math.max(
			0,
			(beside ? artX : 0) + Math.floor(((beside ? art.width : width) - visibleWidth(motto)) / 2),
		);
		if (spacious) lines.push("");
		hits.push({ key: "motto", x, y: lines.length, width: visibleWidth(motto), height: 1 });
		lines.push(" ".repeat(x) + theme.italic(theme.fg(hover === "motto" ? color : "muted", motto)));
	}
	return {
		lines,
		hits,
		room,
		nav: { logoX: logoX - baseLogoX, menuX: entryX - baseEntryX, logoY: startY - anchorY, gaps },
		offset: show && art.offset ? { x: artX - baseX, y: artY - baseY } : undefined,
	};
}
