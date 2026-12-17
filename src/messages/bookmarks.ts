import { background } from "../ui/picker.ts";
import { tr } from "../settings/preferences.ts";
import { PIN, STAR, scrollToMessage } from "./messages.ts";
import {
	copyToClipboard,
	getMarkdownTheme,
	type ExtensionAPI,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import {
	Input,
	Markdown,
	matchesKey,
	truncateToWidth,
	visibleWidth,
	type TuiMouseEvent,
} from "@earendil-works/pi-tui";

type Session = ExtensionContext["sessionManager"];
export function entries(session: Session, all: boolean) {
	const branch = new Set(session.getBranch().map((e) => e.id));
	return session.getEntries().flatMap((e) => {
		if (e.type !== "message") return [];
		const { role } = e.message;
		if (role !== "user" && role !== "assistant") return [];
		const { content } = e.message;
		const label = session.getLabel(e.id);
		if (!all && !label) return [];
		const body =
			typeof content === "string"
				? content
				: content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
		const time = new Date(e.timestamp).toLocaleString("sv-SE").slice(5, 16);
		const where = branch.has(e.id) ? tr("当前", "Current") : tr("其他分支·", "Branch · ") + e.id;
		const title = [label && STAR + " " + label, role, time, where].filter(Boolean).join("  ");
		return [{ id: e.id, role, time, where, label, body, title, search: (title + " " + body).toLowerCase() }];
	});
}

function summary(s: string) {
	return s
		.replace(/\/tmp\/pi-clipboard-[a-f0-9-]+\.\w+/gi, tr("图片", "Image"))
		.replace(/[\x00-\x1f\x7f-\x9f\s]+/g, " ")
		.trim();
}
export function bookmarks(pi: ExtensionAPI) {
	for (const all of [false, true])
		pi.registerCommand(all ? "bookmark" : "bookmarks", {
			description: all
				? tr("浏览消息，添加或编辑书签", "Browse messages and edit bookmarks")
				: tr("搜索书签 · 阅读原文 · 复制 Markdown", "Search bookmarks · read · copy Markdown"),
			async handler(query, ctx) {
				if (ctx.mode !== "tui" || !ctx.hasUI) return;
				await ctx.ui.custom<void>(
					(tui, theme, _, done) => {
						const input = new Input({ prompt: tr("  搜索  ", "  Search  ") });
						input.setValue(query.trim());
						input.focused = true;
						const editor = new Input({ prompt: tr("  标签  ", "  Label  ") });
						const buttons: { x: number; end: number; key: string }[] = [];
						let editing = false,
							detail = false,
							offset = 0,
							status = "",
							pos = 0,
							top = 0,
							bodyRows = 0,
							left = 0,
							split = false;
						let items = entries(ctx.sessionManager, all),
							filtered = items;
						let preview: Markdown | undefined,
							previewId = "";
						const dim = (s: string) => theme.fg("dim", s);
						const accent = (s: string) => theme.fg("accent", s);
						const border = (s: string) => theme.fg("borderMuted", s);
						function filter() {
							const q = input.getValue().trim().toLowerCase();
							filtered = items.filter((e) => e.search.includes(q));
							pos = Math.max(0, Math.min(filtered.length - 1, pos));
							offset = 0;
						}
						filter();
						if (all) pos = Math.max(0, filtered.length - 1);
						function startEdit() {
							const item = filtered[pos];
							if (!item) return;
							editor.setValue(item.label ?? "");
							editing = true;
							editor.focused = true;
							input.focused = false;
						}
						function keypress(key: string) {
							const item = filtered[pos];
							status = "";
							if (!editing && item?.label && matchesKey(key, "ctrl+d")) {
								pi.setLabel(item.id, undefined);
								items = entries(ctx.sessionManager, all);
								filter();
								editing = false;
								input.focused = true;
								editor.focused = false;
								if (!filtered.length) detail = false;
								status = tr("已移除书签", "Bookmark removed");
							} else if (editing) {
								if (matchesKey(key, "enter") || matchesKey(key, "escape")) {
									if (matchesKey(key, "enter") && item) {
										const v = editor.getValue().trim() || undefined;
										if (v !== item.label) {
											pi.setLabel(item.id, v);
											items = entries(ctx.sessionManager, all);
											filter();
											status = v ? tr("已保存书签", "Bookmark saved") : tr("已移除书签", "Bookmark removed");
											if (!filtered.length) detail = false;
										}
									}
									editing = false;
									editor.focused = false;
									input.focused = true;
								} else editor.handleInput(key);
							} else if (matchesKey(key, "escape")) {
								if (detail) {
									detail = false;
									offset = 0;
								} else return done();
							} else if (item && matchesKey(key, "ctrl+x")) {
								if (!item.body) status = tr("没有可复制的正文", "No text to copy");
								else
									void copyToClipboard(item.body)
										.then(
											() => {
												status = tr("已复制 Markdown", "Markdown copied");
											},
											() => {
												status = tr("复制失败", "Copy failed");
											},
										)
										.finally(() => tui.requestRender());
							} else if (item && matchesKey(key, "ctrl+g")) {
								if (scrollToMessage(tui, item.id)) return done();
								status = tr("此消息不在当前可见会话中，可按 Enter 阅读", "Not in view. Press Enter to read");
							} else if (matchesKey(key, "ctrl+e")) startEdit();
							else if (matchesKey(key, "enter") && item) {
								if (all && !detail) startEdit();
								else {
									detail = !detail;
									offset = 0;
								}
							} else if (
								matchesKey(key, "up") ||
								matchesKey(key, "down") ||
								matchesKey(key, "pageUp") ||
								matchesKey(key, "pageDown")
							) {
								const delta =
									(matchesKey(key, "up") || matchesKey(key, "pageUp") ? -1 : 1) *
									(matchesKey(key, "pageUp") || matchesKey(key, "pageDown") ? Math.max(1, bodyRows - 1) : 1);
								if (detail) offset = Math.max(0, offset + delta);
								else {
									pos = Math.max(0, Math.min(filtered.length - 1, pos + delta));
									offset = 0;
								}
							} else if (!detail) {
								input.handleInput(key);
								pos = 0;
								filter();
							}
							tui.requestRender();
						}
						return {
							invalidate() {
								preview?.invalidate();
								input.invalidate();
								editor.invalidate();
							},
							render(width) {
								const w = Math.max(1, width - 2);
								const fit = (s: string, n = w) => {
									const line = truncateToWidth(s, n);
									return line + " ".repeat(Math.max(0, n - visibleWidth(line)));
								};
								const row = (s: string) => border("│") + background(theme, fit(s)) + border("│");
								const title = all ? tr(" 消息收藏 ", " Save message ") : tr(" 我的书签 ", " Bookmarks ");
								const badge = filtered.length ? pos + 1 + " / " + filtered.length : "0";
								const titleText = accent(theme.bold(title)) + dim(" · " + badge + " ");
								const header =
									border("╭─") +
									titleText +
									border("─".repeat(Math.max(0, w - visibleWidth(titleText) - 1)) + "╮");
								const edit = editing ? editor : input;
								const rows = [header, row(edit.render(w)[0] ?? ""), border("├" + "─".repeat(w) + "┤")];
								bodyRows = Math.max(2, Math.min(22, Math.floor(tui.terminal.rows * 0.88) - 6));
								split = !detail && w >= 82;
								left = split ? Math.min(46, Math.floor(w * 0.41)) : w;
								const item = filtered[pos];
								const capacity = Math.max(1, Math.floor(bodyRows / 3));
								top = Math.max(0, Math.min(pos - Math.floor(capacity / 2), filtered.length - capacity));
								const menu: string[] = [];
								for (const [i, it] of filtered.slice(top, top + capacity).entries()) {
									const selected = top + i === pos;
									const marker = it.label ? theme.fg("warning", STAR) : "○";
									const name = summary(it.label || it.body) || tr("图片", "Image");
									const heading =
										(selected ? accent(" › ") : "   ") +
										marker +
										" " +
										(selected ? accent(theme.bold(name)) : name);
									menu.push(
										heading,
										dim(
											"     " +
												(it.role === "user" ? tr("你", "You") : tr("助手", "Assistant")) +
												" · " +
												it.time +
												" · " +
												it.where,
										),
										"",
									);
								}
								let body: readonly string[] = [];
								const previewWidth = split ? w - left - 1 : w;
								if (item && (split || detail)) {
									if (item.id !== previewId || !preview) {
										previewId = item.id;
										preview = new Markdown(
											item.body || tr("[图片消息]", "[Image]"),
											1,
											0,
											getMarkdownTheme(),
										);
									}
									const rendered = preview.render(previewWidth);
									offset = Math.min(offset, Math.max(0, rendered.length - bodyRows + 2));
									body = [
										accent(
											" " +
												(item.role === "user"
													? tr("你的消息", "Your message")
													: tr("助手回复", "Assistant reply")),
										) + dim("   " + item.time + "   " + item.where),
										"",
										...rendered.slice(offset),
									];
								}
								for (let i = 0; i < bodyRows; i++) {
									if (!item)
										rows.push(
											row(
												i === 1
													? accent(
															items.length
																? tr("  没有匹配的消息", "  No matches")
																: tr("  还没有书签", "  No bookmarks yet"),
														)
													: i === 3
														? dim(
																tr("  点击消息旁的 ", "  Click ") +
																	PIN +
																	tr(" 或用 /bookmark 添加", " or use /bookmark"),
															)
														: "",
											),
										);
									else if (detail) rows.push(row(body[i] ?? ""));
									else
										rows.push(row(fit(menu[i] ?? "", left) + (split ? border("│") + (body[i] ?? "") : "")));
								}
								const controls = editing
									? [
											[tr("保存", "Save"), "\r"],
											[tr("取消", "Cancel"), "\x1b"],
										]
									: [
											[tr("定位", "Jump"), "\x07"],
											[tr("编辑", "Edit"), "\x05"],
											[tr("复制", "Copy"), "\x18"],
										];
								if (!editing && item?.label) controls.push([tr("移除", "Remove"), "\x04"]);
								buttons.length = 0;
								let bar = " ";
								if (item)
									for (const [label, key] of controls) {
										const button = "[" + label + "]";
										const x = 1 + visibleWidth(bar),
											end = x + visibleWidth(button);
										if (end > w + 1) break;
										buttons.push({ x, end, key });
										bar +=
											(label === tr("移除", "Remove") ? theme.fg("error", button) : accent(button)) + " ";
									}
								const hint = editing
									? tr("Enter 保存 · Esc 取消", "Enter save · Esc cancel")
									: detail
										? tr("↑↓ 翻阅 · Esc 返回", "↑↓ scroll · Esc back")
										: (all ? tr("Enter 添加", "Enter add") : tr("Enter 阅读", "Enter read")) +
											tr(" · Esc 关闭", " · Esc close");
								rows.push(
									border("├" + "─".repeat(w) + "┤"),
									row(bar + (status ? accent(status) : dim(hint))),
									border("╰" + "─".repeat(w) + "╯"),
								);
								return rows.map((l) => truncateToWidth(l, width));
							},
							handleInput: keypress,
							handleMouse(e: TuiMouseEvent) {
								if (e.type === "click" && e.button === "left" && e.y === bodyRows + 4) {
									const b = buttons.find((b) => e.x >= b.x && e.x < b.end);
									if (b) {
										keypress(b.key);
										return { handled: true, render: true };
									}
								}
								if (editing) {
									if (e.y === 1) return editor.handleMouse({ ...e, x: e.x - 1, width: e.width - 2 });
									return;
								}
								if (e.type === "wheel") {
									const d = e.wheelDelta ?? 0;
									if (detail || (split && e.x > left)) offset = Math.max(0, offset + d);
									else pos = Math.max(0, Math.min(filtered.length - 1, pos + Math.sign(d)));
									return { handled: true, render: true };
								}
								if (e.type !== "click" || e.button !== "left" || e.y < 3 || e.y >= bodyRows + 3) return;
								if (detail) {
									detail = false;
									offset = 0;
								} else if (split && e.x > left) detail = true;
								else {
									const index = top + Math.floor((e.y - 3) / 3);
									if (index >= filtered.length || index >= top + Math.max(1, Math.floor(bodyRows / 3)))
										return;
									pos = index;
									offset = 0;
									if (e.x <= 5) startEdit();
									else if (!split || (e.clickCount ?? 1) > 1) detail = true;
								}
								return { handled: true, render: true };
							},
						};
					},
					{ overlay: true, overlayOptions: { width: "94%", maxHeight: "94%" } },
				);
			},
		});
}
