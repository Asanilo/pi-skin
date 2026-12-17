import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	fuzzyFilter,
	getKeybindings,
	getSelectPageIndex,
	matchesKey,
	visibleWidth,
	wrapTextWithAnsi,
} from "@earendil-works/pi-tui";
import { Panel, fit, showPanel, windowStart } from "./picker.ts";
import { tr } from "../settings/preferences.ts";

type Choice = {
	id: string;
	label: string;
	currentValue: string;
	description?: string;
	dirty?: boolean;
};
type Options = {
	title: string;
	tabs?(): string[];
	items(tab: number): Choice[];
	change(tab: number, id: string, step: number): void;
	status?(): string;
	search?: boolean;
	save?(): void;
	reload?(): boolean;
};

// All three full panels share the Better Render layout. Each extension still
// owns its settings and decides whether changes are staged or immediate.
export async function compactSettings(ctx: ExtensionContext, nested: boolean, options: Options) {
	let status = false;
	await showPanel<void>(
		ctx,
		false,
		(tui, theme) => {
			let tab = 0,
				query = "",
				pageSize = 8,
				offset = 0;
			const selection = [0];
			const rows = () => {
				const items = options.items(tab);
				return query ? fuzzyFilter(items, query, (i) => [i.id, i.label, i.description].join(" ")) : items;
			};
			function select(index: number) {
				selection[tab] = Math.max(0, Math.min(index, rows().length - 1));
			}
			function move(delta: number) {
				if (status) {
					offset = Math.max(0, offset + delta);
					return;
				}
				const n = rows().length;
				if (n) selection[tab] = (selection[tab] + delta + n) % n;
			}
			function change(step: number) {
				const item = rows()[selection[tab]];
				if (!item) return;
				options.change(tab, item.id, step);
				select(selection[tab]);
				tui.requestRender();
			}
			function switchTab(index: number) {
				const count = options.tabs?.().length ?? 0;
				if (!count) return;
				tab = (index + count) % count;
				selection[tab] ??= 0;
			}
			function confirm(end: () => void) {
				if (!options.save) return change(1);
				options.save();
				end();
			}
			return {
				input(key, end) {
					const kb = getKeybindings();
					if (
						matchesKey(key, "escape") ||
						kb.matches(key, "tui.select.cancel") ||
						(options.tabs && key === "q")
					)
						return end();
					const forward = matchesKey(key, "tab"),
						back = matchesKey(key, "shift+tab");
					const left = matchesKey(key, "left"),
						right = matchesKey(key, "right");
					if (options.tabs && (forward || back || left || right))
						return switchTab(tab + (back || left ? -1 : 1));
					if (options.status && (forward || back)) {
						status = !status;
						offset = 0;
						return;
					}
					if (kb.matches(key, "tui.select.up")) return move(-1);
					if (kb.matches(key, "tui.select.down")) return move(1);
					if (status) return;
					const page = getSelectPageIndex(kb, key, selection[tab], rows().length, pageSize);
					if (page !== undefined) return select(page);
					if (kb.matches(key, "tui.select.confirm") || (options.save && matchesKey(key, "ctrl+s")))
						return confirm(end);
					if (left || right || matchesKey(key, "space")) return change(left ? -1 : 1);
					if (!options.search) return;
					if (matchesKey(key, "backspace")) query = [...query].slice(0, -1).join("");
					else if (key && !/[\x00-\x1f\x7f-\x9f]/.test(key)) query += key;
					else return;
					select(0);
				},
				scroll: move,
				click(key, end) {
					if (key === "save") return confirm(end);
					if (key === "status") {
						status = !status;
						offset = 0;
						return;
					}
					if (key.startsWith("tab:")) return switchTab(Number(key.slice(4)));
					if (key.startsWith("item:")) {
						select(Number(key.slice(5)));
						change(1);
					}
				},
				render(width, height, hover) {
					const p = new Panel(theme, width, hover, "borderMuted");
					const dim = (s: string) => theme.fg("dim", s);
					const tabs = options.tabs?.();
					const subtitle = status ? tr("运行状态", "Status") : tr("显示设置", "Settings");
					p.rule("top");
					p.line(p.hot(options.title) + dim("   " + subtitle), p.chip("close", "  ", p.inner - 3));
					p.rule();
					if (tabs && height >= 7) {
						const cell = Math.floor(p.inner / tabs.length);
						p.line(
							tabs.map((label, i) => p.chip("tab:" + i, fit(label, cell), i * cell, i === tab)).join(""),
						);
						if (height >= 12) p.line();
					}
					if (query) p.line(dim("  ") + query);
					const available = Math.max(1, height - p.y - 2);
					let counter = "";
					let dirty = false;
					if (status) {
						const lines = options.status!()
							.split("\n")
							.flatMap((l) => wrapTextWithAnsi(l, p.inner));
						offset = Math.min(offset, Math.max(0, lines.length - available));
						for (const line of lines.slice(offset, offset + available)) p.line(line);
					} else {
						const items = rows(),
							pos = selection[tab];
						dirty = !!options.save && options.items(tab).some((i) => i.dirty);
						const detail = available >= 6 ? Math.min(3, available - 4) : 0;
						pageSize = Math.min(9, available - detail);
						const firstRow = p.y;
						const start = windowStart(pos, items.length, pageSize);
						const valueSize = Math.max(1, ...items.map((i) => visibleWidth(i.currentValue)));
						const labelSize = Math.max(
							1,
							Math.min(p.inner - valueSize - 6, Math.max(1, ...items.map((i) => visibleWidth(i.label)))),
						);
						if (!items.length) p.line(dim(tr("没有匹配项", "No matches")));
						if (items.length > pageSize) counter = pos + 1 + "/" + items.length;
						for (let index = start; index < Math.min(start + pageSize, items.length); index++) {
							const item = items[index],
								selected = index === pos,
								key = "item:" + index;
							const value = item.currentValue + (item.dirty ? " ●" : "");
							const label = (selected ? "→ " : "  ") + fit(item.label, labelSize) + "  ";
							p.hit(key, 0, p.inner);
							p.line(
								hover === key
									? theme.fg("syntaxVariable", theme.bold(label + value))
									: selected
										? theme.fg("accent", label + value)
										: label + theme.fg(item.dirty ? "warning" : "muted", value),
							);
						}
						// Keep OpenTUI tab targets fixed when switching to a shorter list.
						if (tabs) while (p.y < firstRow + pageSize) p.line();
						if (detail) {
							p.line();
							const lines = wrapTextWithAnsi(items[pos]?.description ?? "", Math.max(1, p.inner - 2));
							for (let i = 0; i < detail - 1; i++) p.line(dim("  " + (lines[i] ?? "")));
						}
					}
					const exit = "Esc " + (nested ? tr("返回", "Back") : tr("关闭", "Close"));
					let hint = "";
					if (options.save) {
						const save = tr("Enter 保存", "Enter save");
						hint =
							p.chip("save", save, 0) +
							dim(
								options.reload?.()
									? " · /reload"
									: dirty
										? tr("  ● 未保存", "  ● Unsaved")
										: query
											? ""
											: tr("  键入搜索", "  Type to filter"),
							);
					} else if (options.status) {
						hint = p.chip(
							"status",
							status ? tr("Tab 设置", "Tab settings") : tr("Tab 状态", "Tab status"),
							0,
						);
					} else if (tabs) hint = dim(tr("Tab 切换", "Tab switch"));
					const right = dim((counter ? counter + "   " : "") + exit);
					p.line(hint, right);
					p.rule("bottom");
					return { lines: p.lines, hits: p.hits };
				},
			};
		},
		() => (status ? 80 : 52),
	);
}
