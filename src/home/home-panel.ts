import { characterFox, scarfCharacters } from "./fox/render.ts";
import type { SettingsPopup } from "../settings/settings-links.ts";
import { settingsPages, sectionTitle, layouts, type Menu, type Entry } from "../settings/settings-pages.ts";
import { preview } from "../settings/settings-preview.ts";
import { sessionBrowser } from "./resume.ts";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Input, matchesKey, visibleWidth, wrapTextWithAnsi, sliceByColumn } from "@earendil-works/pi-tui";
import { catalogue } from "./catalogue.ts";
import { updateCount, updateView } from "./update.ts";
import { prefs, tr, title, savePreferences } from "../settings/preferences.ts";
import { fit, Panel, showPanel, windowStart } from "../ui/picker.ts";
import { icons, landing, type Hit } from "./landing.ts";
import { editColor } from "../ui/gradient.ts";
import { pixelLogo } from "./logo.ts";
import { sceneCache } from "./scenery.ts";
import { paletteFor } from "../theme/palette.ts";

export type Result = { command: string } | { insert: string } | { session: string } | { models: true };
export function layoutFor(width: number, height: number) {
	if (prefs.layout === "side" && width >= 66 && height >= 15) return "side";
	if (prefs.layout === "below" && width >= 42 && height >= 20) return "below";
	return "center";
}
function layoutNames() {
	return [tr("A 居中", "A Center"), tr("B 下方", "B Below"), tr("C 左右", "C Side")];
}
export async function openHome(
	ctx: ExtensionContext,
	pi: ExtensionAPI,
	menu: Menu,
	initial: string,
	art?: (compact: boolean) => readonly string[] | undefined,
) {
	const commands = pi.getCommands();
	let page = initial,
		pos = 0,
		tab = 0,
		search = new Input({ prompt: "  ", placeholder: tr("搜索", "Search") });
	const history: { page: string; pos: number; search: Input }[] = [];
	type Action = Result | { popup: SettingsPopup };
	const showPage = () =>
		showPanel<Action>(ctx, false, (tui, theme) => {
			let settings: ReturnType<typeof settingsPages> | undefined;
			const pins = commands.some((c) => c.name === "bookmarks");
			const updates = updateView(menu, pi, ctx, () => tui.requestRender());
			const sessions = sessionBrowser(ctx, () => tui.requestRender());
			if (page === "Resume") void sessions.load();
			const base = () => history[0]?.page ?? page;
			const browsing = () =>
				["Resume", "Skills", "Prompts", "Commands", "Installed"].includes(page) || page.startsWith("group:");
			function items(): Entry[] {
				if (page === "Extensions") return [];
				if (!browsing()) return (settings ??= settingsPages(pi, ctx, menu, tui, commands)).items(page);
				const query = search.getValue().trim().toLowerCase();
				return (page === "Resume" ? sessions.rows() : catalogue(page, commands)).filter((c) =>
					(c.name + " " + c.info).toLowerCase().includes(query),
				);
			}
			function reset(key: string) {
				if (page === "Resume") sessions.close();
				page = key;
				if (page === "Resume") void sessions.load();
				pos = 0;
				search = new Input({ prompt: "  ", placeholder: tr("搜索", "Search") });
			}
			type End = (result?: Action) => void;
			function back(end: End) {
				const parent = history.pop();
				if (parent) {
					reset(parent.page);
					pos = parent.pos;
					search = parent.search;
				} else end();
			}
			function act(key: string, end: End, step = 1) {
				const [kind, ...rest] = key.split(":");
				const value = rest.join(":");
				if (page === "Extensions" && updates.reading && kind !== "tab") {
					updates.readerAction(kind);
					return;
				}
				switch (kind) {
					case "notes":
						return updates.showNotes();
					case "check":
						return void updates.check();
					case "install":
						return void updates.install();
					case "package":
						return updates.pick(Number(value));
					case "update":
						return updates.select(value);
					case "set": {
						const [field, n] = rest;
						pos = ["language", "surface", "layout"].indexOf(field);
						if (field === "layout") savePreferences({ layout: layouts[Number(n)] });
						else if (field === "language") savePreferences({ language: n === "0" ? "zh" : "en" });
						else savePreferences({ surface: n === "0" ? "solid" : "transparent" });
						break;
					}
					case "tab":
						if (updates.reading) updates.readerAction("back");
						if (value === base()) return end();
						if (value === "Models") return end({ models: true });
						history.length = 0;
						reset(value);
						break;
					case "group":
					case "page":
						history.push({ page, pos, search });
						reset(kind === "group" ? key : value);
						break;
					case "back":
						back(end);
						break;
					case "scope":
						pos = 0;
						void sessions.load(!sessions.all);
						break;
					case "resume": {
						const path = sessions.path(Number(value));
						if (path) return end({ session: path });
						break;
					}
					case "navigation":
						if (menu.adjustNav) return end({ popup: menu.adjustNav });
						break;
					case "placement":
						if (menu.adjustPortrait) return end({ popup: menu.adjustPortrait });
						break;
					case "color":
						if (value === "gradientStart" || value === "gradientEnd")
							return end({ popup: (ctx) => editColor(ctx, value) });
						break;
					case "run": {
						const popup = settings?.panels?.[value.slice(1)];
						return end(popup ? { popup } : { command: value });
					}
					case "insert":
						if (value === "/skin-settings" && page.startsWith("group:")) {
							history.length = 0;
							reset("Settings");
							return;
						}
						return end({ insert: value });
					case "swap":
						menu.swap(Number(page.slice(4)), value);
						back(end);
						break;
					case "language":
						savePreferences({ language: prefs.language === "zh" ? "en" : "zh" });
						break;
					case "surface":
						savePreferences({ surface: prefs.surface === "solid" ? "transparent" : "solid" });
						break;
					case "layout":
						savePreferences({ layout: layouts[(layouts.indexOf(prefs.layout) + step + 3) % 3] });
						break;
					case "row": {
						pos = Number(value);
						const item = items()[pos];
						if (item && (!browsing() || page === "Resume")) act("apply", end);
						break;
					}
					case "apply": {
						if (page === "Extensions") return void updates.check();
						const item = items()[pos];
						if (item?.change) item.change(step);
						else if (item) act(item.action, end);
						break;
					}
				}
			}
			function move(delta: number) {
				if (page === "Extensions") return updates.scroll(delta);
				const count = items().length;
				pos = count ? (pos + delta + count) % count : 0;
			}
			const scene = sceneCache();
			const hasFox = () => prefs.showPortrait && prefs.portraitSource !== "custom";
			const thumbnails = new Map<string, string[]>();
			function foxThumbnail(width: number, rows: number) {
				const key = prefs.portraitSource + width;
				let lines = thumbnails.get(key);
				if (!lines) {
					lines =
						prefs.portraitSource === "fox"
							? scarfCharacters(theme, {}, width, rows)
							: characterFox(theme, {}, width, rows);
					thumbnails.set(key, lines);
				}
				return lines;
			}
			return {
				dispose() {
					sessions.close();
				},
				input(key, end) {
					const switchTab = matchesKey(key, "tab") || matchesKey(key, "shift+tab");
					if (page === "Extensions" && updates.reading && !switchTab) return updates.readerInput(key);
					if (page === "Resume" && matchesKey(key, "ctrl+a")) return act("scope", end);
					if (matchesKey(key, "escape")) return back(end);
					if (switchTab) {
						tab = (Math.max(0, menu.slots.indexOf(base())) + (matchesKey(key, "tab") ? 1 : 3)) % 4;

						const direction = matchesKey(key, "tab") ? 1 : 3;
						while (menu.slots[tab] === "Models") tab = (tab + direction) % 4;
						act("tab:" + menu.slots[tab], end);
						return;
					}
					if (page === "Extensions") {
						if (matchesKey(key, "l")) return updates.showNotes();
						if (matchesKey(key, "u")) return void updates.install();
						if (matchesKey(key, "c")) return void updates.check();
						if (matchesKey(key, "left")) return updates.select("official");
						if (matchesKey(key, "right")) return updates.select("extensions");
					}
					if (matchesKey(key, "up") || matchesKey(key, "down")) return move(matchesKey(key, "up") ? -1 : 1);
					if (matchesKey(key, "enter")) return act("apply", end);
					if (browsing()) {
						const prev = search.getValue();
						search.handleInput(key);
						if (prev !== search.getValue()) pos = 0;
					} else if (matchesKey(key, "left") || matchesKey(key, "right") || matchesKey(key, "space")) {
						const item = items()[pos];
						if (item && (item.change || ["language", "surface", "layout"].includes(item.action)))
							act("apply", end, matchesKey(key, "left") ? -1 : 1);
					}
				},
				click: act,
				scroll: move,
				render(width, height, hover) {
					const layout = layoutFor(width, height);
					const side = layout === "side",
						below = layout === "below";
					const list = items(),
						current = list[pos];
					const example =
						page === "Logo"
							? pixelLogo(theme, prefs.color, -1, 4, 30, paletteFor(tui)).map(
									(line) => " ".repeat(Math.max(0, Math.floor((32 - visibleWidth(line)) / 2))) + line,
								)
							: settings
								? preview(page, settings, theme, 32, pins)
								: [];
					const sample = example.length ? [theme.fg("muted", tr("效果示例", "Preview")), "", ...example] : [];
					while (sample.length && sample.length < 10) sample.push("");
					const mini = below && width >= 66 && height >= 24 && !updates.reading;
					const heading = below ? (mini ? 9 : 6) : 0;
					const split =
						sample.length > 0 &&
						width >= (side ? 94 : 77) &&
						height - heading - (layout === "center" ? 8 : 6) >= sample.length;
					// A Kitty thumbnail embeds the full PNG in the row, even on scroll.
					// Use the compact sidebar while reading and give its space to the text.
					const sideWidth = side ? (!updates.reading && !split && width >= 106 && height >= 19 ? 51 : 17) : 0;
					const extra = split ? 36 : 0;
					const w = Math.min(width - sideWidth - extra, updates.reading ? 96 : split ? 54 : below ? 78 : 65);
					const left = Math.max(0, Math.floor((width - w - sideWidth - extra) / 2));
					const p = new Panel(theme, w + extra, hover);
					const name = page.startsWith("group:")
						? page.slice(6)
						: page.startsWith("slot")
							? title("Shortcuts")
							: sectionTitle(page);
					const badge = updateCount(menu);
					const unread = menu.news?.any;
					function tabLabel(k: string, width: number) {
						const suffix = k === "Extensions" ? (unread ? " ●" : "") + (badge ? " ↑" + badge : "") : "";
						const label = title(k) + suffix;
						const full = icons[k] + "  " + label;
						return (
							[full, icons[k] + " " + label, label, icons[k] + suffix].find(
								(text) => visibleWidth(text) < width,
							) ?? icons[k]
						);
					}
					if (layout === "center") {
						p.rule("top");
						const cell = Math.floor(p.inner / menu.slots.length);
						p.line(
							menu.slots
								.map((k, i) =>
									p.chip("tab:" + k, fit(tabLabel(k, cell), cell), i * cell, menu.slots[i] === base()),
								)
								.join(""),
						);
					}
					if (page === "Extensions") updates.draw(p, height - heading);
					else {
						p.header((icons[base()] ?? "") + "  " + name, history.length > 0);
						const catalog = browsing(),
							wide = catalog && page !== "Resume" && p.inner >= 49;
						if (catalog) {
							search.focused = true;
							const scope =
								page === "Resume"
									? sessions.all
										? tr(" 全部目录 ⇄ ", " All folders ⇄ ")
										: tr(" 当前目录 ⇄ ", " This folder ⇄ ")
									: "";
							const available = Math.max(1, p.inner - visibleWidth(scope));
							p.line(search.render(available)[0], scope ? p.chip("scope", scope, available) : "");
							p.rule();
						}
						const detailRows = catalog && !wide && height - heading >= 14 ? (page === "Resume" ? 2 : 3) : 0;
						const remaining = Math.max(1, height - heading - p.y - 3 - detailRows);
						const count = Math.min(remaining, catalog ? 8 : list.length);
						const stacked =
							!split && sample.length && p.inner >= 32 && remaining >= count + sample.length + 1;
						const spaced = !catalog && remaining >= 2 * count - 1 + (stacked ? sample.length + 1 : 0);
						const separate = !catalog && !spaced && remaining > count && page === "Settings";
						const start = windowStart(pos, list.length, count);
						const col = wide ? Math.floor(p.inner * 0.4) : p.inner;
						const description = current?.info ?? "";
						const detail =
							wide && current
								? [p.hot(current.name), "", ...wrapTextWithAnsi(description, p.inner - col - 4)]
								: [];

						const bodyStart = p.y;
						const bodyHeight = Math.max(spaced ? 2 * count - 1 : count, split ? sample.length : 0);
						const exampleStart = bodyStart + Math.floor((bodyHeight - sample.length) / 2);
						const exampleRow = () => (split ? p.dim(" │  ") + fit(sample[p.y - exampleStart] ?? "", 32) : "");
						for (let i = 0; i < count; i++) {
							const index = start + i,
								item = list[index],
								key = "row:" + index;
							if (spaced && i > 0) p.line("", exampleRow());
							if (separate && index === 3) p.rule();
							if (!catalog && item) {
								const values =
									item.action === "layout"
										? w >= 46
											? layoutNames()
											: ["A", "B", "C"]
										: item.action === "language"
											? ["简体中文", "English"]
											: item.action === "surface"
												? [tr("实心", "Solid"), tr("透明", "Transparent")]
												: [];
								const size = values.map((v) => visibleWidth(v) + 2).reduce((a, b) => a + b, 0);
								if (values.length && p.inner > size + visibleWidth(item.name) + 3) {
									let x = p.inner - size;
									const chips = values
										.map((v, j) => {
											const active = item.action === "layout" ? layouts[j] === prefs.layout : item.tail === v;
											const k = "set:" + item.action + ":" + j;
											const token = p.chip(k, " " + v + " ", x, active);
											x += visibleWidth(token);
											return token;
										})
										.join("");
									p.hit(key, 0, p.inner - size);
									p.line(
										key === hover
											? theme.fg("syntaxVariable", "  " + item.name)
											: pos === index
												? p.hot("› " + item.name)
												: "  " + item.name,
										chips,
									);
								} else p.row(key, item.name, pos === index, item.tail, exampleRow());
							} else {
								if (item) p.hit(key, 0, col);
								if (current && wide && i === count - 1) {
									p.hit("apply", col + 3, p.inner - col - 3);
									detail[i] = p.hot(
										page === "Installed"
											? tr("查看命令 ›", "View commands ›")
											: current.action.startsWith("page:")
												? tr("打开设置 ›", "Open settings ›")
												: tr("填入输入框 ↵", "Insert command ↵"),
									);
								}

								const label = item
									? (index === pos ? "› " : "  ") +
										(page === "Resume"
											? "  "
											: page === "Installed"
												? "  "
												: page === "Skills"
													? "  "
													: "") +
										item.name +
										(item.tail && page !== "Resume" ? " " + item.tail : "")
									: i === 0
										? page === "Resume"
											? sessions.empty()
											: tr("没有匹配项", "No matches")
										: "";
								const text =
									key === hover
										? theme.fg("syntaxVariable", theme.bold(label))
										: index === pos
											? p.hot(label)
											: label;
								if (page === "Resume" && item) p.line(text, p.dim(item.tail ?? ""));
								else p.line(fit(text, col) + (wide ? p.dim(" │ ") + (detail[i] ?? "") : ""));
							}
						}
						while (split && p.y < bodyStart + bodyHeight) p.line("", exampleRow());
						if (stacked) {
							p.rule();
							for (const line of sample) p.line(" ".repeat(Math.floor((p.inner - 32) / 2)) + line);
						}
						if (detailRows) {
							p.rule();
							const desc = wrapTextWithAnsi(description, p.inner);
							p.line(desc[0]);
							if (detailRows === 3) p.line(desc[1]);
						}
						const action =
							wide || !catalog || !current
								? undefined
								: page === "Resume"
									? tr(" 恢复 ↵ ", " Resume ↵ ")
									: page === "Installed" || current.action.startsWith("page:")
										? tr(" 打开 › ", " Open › ")
										: tr(" 填入 ↵ ", " Insert ↵ ");
						const hint =
							!catalog && settings?.reload
								? tr("已保存 · 请 /reload", "Saved · /reload")
								: list.length > count
									? pos + 1 + "/" + list.length + "   ↑↓"
									: page === "Advanced"
										? "↗ " + tr("独立面板", "Separate panel")
										: tr("自动保存", "Auto-save");
						p.finish(
							(catalog ? (list.length ? pos + 1 + "/" + list.length + "   " : "") : hint + "    ") +
								"Esc " +
								(history.length ? tr("返回", "Back") : tr("关闭", "Close")),
							action,
						);
					}
					const lines: string[] = [],
						hits: Hit[] = [];
					const addTab = (i: number, x: number, y: number, span: number) => {
						const k = menu.slots[i],
							id = "tab:" + k;
						hits.push({ x, y, width: span, height: 1, key: id });
						const text = fit((base() === k ? "› " : "  ") + tabLabel(k, span - 2), span);
						return hover === id
							? theme.fg("syntaxVariable", theme.bold(text))
							: base() === k
								? p.hot(text)
								: text;
					};
					if (below) {
						const logo = pixelLogo(theme, prefs.color, -1, 2, 14, paletteFor(tui));
						const logoSpan = visibleWidth(logo[0]) + 2;
						const small = mini ? art?.(true) : undefined;
						const image =
							small ??
							(mini && hasFox()
								? foxThumbnail(16, 7).map((line) => " " + line + " ")
								: mini && prefs.scenery
									? scene(theme, true, paletteFor(tui))
									: []);
						const start = Math.max(0, Math.floor((width - logoSpan - 34 - (image.length ? 20 : 0)) / 2));
						const x = start + (image.length ? 20 : 0);
						const span = Math.min(17, Math.floor((width - x - logoSpan) / 2));
						for (let y = 0; y < heading - 1; y++) {
							const row = y - (mini ? 2 : 0);
							const leftPart = image.length
								? " ".repeat(start) + (image[y] ?? "") + " ".repeat(small || !image[y] ? 20 : 2)
								: " ".repeat(x);
							lines.push(
								leftPart +
									(logo[row] ?? "") +
									(row === 0 || row === 2
										? "  " +
											addTab(row, x + logoSpan, y, span) +
											addTab(row + 1, x + logoSpan + span, y, span)
										: ""),
							);
						}
						lines.push("");
					}
					const top = lines.length;
					const sideArt = sideWidth === 51 ? art?.(false) : undefined;
					const hero =
						side && sideWidth === 51
							? landing(theme, {
									width: 49,
									height: 32,
									fresh: false,
									slots: menu.slots,
									updates: badge,
									unread,
									signature: "",
									color: prefs.color,
									terminal: paletteFor(tui),
									frame: -1,
									active: base(),
									localize: true,
									hover: hover.replace(/^tab:/, ""),
									art: sideArt
										? { width: 28, lines: sideArt, image: true }
										: hasFox()
											? { width: 28, image: false, lines: foxThumbnail(28, 13) }
											: prefs.scenery
												? {
														width: 28,
														lines: scene(theme, false, paletteFor(tui)).map((s) =>
															sliceByColumn(s, 4, 28, true),
														),
														image: false,
													}
												: undefined,
								})
							: undefined;
					const rows = Math.max(p.y, hero?.lines.length ?? 0);
					const pad = Math.floor((rows - p.y) / 2),
						heroPad = Math.floor((rows - (hero?.lines.length ?? 0)) / 2);
					const startTabs = Math.max(0, Math.floor((rows - 7) / 2));
					if (hero)
						for (const h of hero.hits)
							if (menu.slots.includes(h.key))
								hits.push({ ...h, x: left + h.x, y: h.y + heroPad, key: "tab:" + h.key });
					for (let i = 0; i < rows; i++) {
						const idx = (i - startTabs) / 2;
						const prefix = hero
							? fit(hero.lines[i - heroPad] ?? "", sideWidth)
							: side && Number.isInteger(idx) && idx >= 0 && idx < 4
								? addTab(idx, left, i, sideWidth)
								: " ".repeat(sideWidth);
						lines.push(" ".repeat(left) + prefix + (p.lines[i - pad] ?? ""));
					}
					for (const h of p.hits) hits.push({ ...h, x: h.x + left + sideWidth, y: h.y + top + pad });
					for (let y = 0; y < lines.length; y++) {
						if (y < top + pad || y >= top + pad + p.y)
							hits.push({ key: "outside", x: 0, y, width, height: 1 });
						else {
							hits.push({ key: "outside", x: 0, y, width: left + sideWidth, height: 1 });
							hits.push({
								key: "outside",
								x: left + sideWidth + w + extra,
								y,
								width: width - left - sideWidth - w - extra,
								height: 1,
							});
						}
					}
					// Center short panels in the same footprint so the navigation does
					// not jump when a user switches between Skills and Settings.
					const spare = Math.max(0, Math.min(height, below ? 25 : 24) - lines.length);
					const before = layout === "side" ? Math.floor(spare / 2) : 0;
					if (before) for (const hit of hits) hit.y += before;
					if (before) lines.unshift(...Array(before).fill(""));
					lines.push(...Array(spare - before).fill(""));
					hits.push(
						{ key: "outside", x: 0, y: 0, width, height: before },
						{ key: "outside", x: 0, y: lines.length - spare + before, width, height: spare - before },
					);
					return { lines, hits };
				},
			};
		});
	// Replace the overlay while a full settings panel is open. Keep navigation
	// here, but reacquire the extensions' current values after the panel closes.
	for (;;) {
		const result = await showPage();
		if (!result || !("popup" in result)) return result;
		await result.popup(ctx, true);
	}
}
