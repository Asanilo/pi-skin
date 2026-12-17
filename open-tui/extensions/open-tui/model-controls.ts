import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { getSupportedThinkingLevels } from "@earendil-works/pi-ai/compat";
import { visibleWidth, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { stripAnsi } from "./utils.ts";

type Action = "provider" | "model" | "effort";
type Region = { start: number; end: number; action: Action };

// Measure complete visible fields on the final line, after responsive layout,
// clipping, contributed segments and the editor's copy button.
export function modelRegions(line: string, parts: readonly string[], hasProvider: boolean): Region[] {
	const text = stripAnsi(line);
	const fields = parts.map(stripAnsi);
	const actions: Action[] = hasProvider ? ["provider", "model", "effort"] : ["model", "effort"];
	const result: Region[] = [];
	const separator = " · ";
	let prefix = fields[0] + separator;
	const start = text.indexOf(prefix);
	if (start < 0) return result;
	for (let i = 1; i < fields.length; i++) {
		const field = fields[i]!;
		if (!text.startsWith(prefix + field, start)) break;
		const col = visibleWidth(text.slice(0, start) + prefix);
		result.push({ start: col, end: col + visibleWidth(field), action: actions[i - 1]! });
		prefix += field + separator;
	}
	return result;
}

export function modelMouse(
	event: TuiMouseEvent,
	regions: Region[],
	open: ((action: Action) => void) & { hover?: Action },
) {
	if (event.type === "move") {
		const next = regions.find((r) => event.x >= r.start && event.x < r.end)?.action;
		if (open.hover !== next) {
			open.hover = next;
			return { handled: true, render: true };
		}
		return;
	}
	if (
		event.button !== "left" ||
		event.ctrl ||
		event.alt ||
		event.shift ||
		(event.type !== "click" && event.type !== "press")
	)
		return;
	const hit = regions.find((r) => event.x >= r.start && event.x < r.end);
	if (!hit) return;
	if (event.type === "click") open(hit.action);
	return { handled: true, render: false };
}

import { Input, matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import { showPanel, Panel, windowStart } from "../../../src/ui/picker.ts";
import { clean, tr } from "../../../src/settings/preferences.ts";

type Model = NonNullable<ExtensionContext["model"]>;
type Level = ReturnType<ExtensionAPI["getThinkingLevel"]>;
const same = (a: Model | undefined, b: Model | undefined) => a?.id === b?.id && a?.provider === b?.provider;

export function chooseModel(
	ctx: ExtensionContext,
	all: Model[],
	current: Model | undefined,
	initial: Level,
	action: Action,
) {
	const providers = [...new Set(all.map((m) => m.provider))];
	return showPanel<{ model: Model; level: Level }>(ctx, true, (_, theme) => {
		let zone = action,
			provider = Math.max(0, providers.indexOf(current?.provider ?? ""));
		const search = new Input({ prompt: "  ", placeholder: tr("筛选模型", "Filter models") });
		let models: Model[] = [],
			index = 0,
			level = initial;
		function levels() {
			const model = models[index];
			return model ? getSupportedThinkingLevels(model) : [];
		}
		function highlight(i: number) {
			index = Math.max(0, Math.min(models.length - 1, i));
			const values = levels();
			if (!values.includes(level)) level = values.includes(initial) ? initial : (values[0] ?? "off");
		}
		function filter(preferred?: Model) {
			const q = search.getValue().toLowerCase().trim();
			models = all.filter(
				(m) => m.provider === providers[provider] && [m.id, m.name].join(" ").toLowerCase().includes(q),
			);
			highlight(models.findIndex((m) => same(m, preferred)));
		}
		filter(current);
		function bank(i: number) {
			provider = (i + providers.length) % providers.length;
			search.setValue("");
			level = initial;
			filter(current);
		}
		function step(delta: number) {
			if (zone === "provider") bank(provider + delta);
			else if (zone === "effort") {
				const values = levels();
				if (values.length) level = values[(values.indexOf(level) + delta + values.length) % values.length];
			} else highlight(index + delta);
		}
		type End = (result?: { model: Model; level: Level }) => void;
		const apply = (end: End) => {
			if (models[index]) end({ model: models[index], level });
		};
		return {
			click(key, end) {
				const [type, n] = key.split(":");
				if (type === "bank") {
					bank(+n);
					zone = "provider";
				}
				if (type === "move") {
					bank(provider + Number(n));
					zone = "provider";
				}
				if (type === "model") {
					highlight(+n);
					zone = "model";
				}
				if (type === "level") {
					level = levels()[+n] ?? level;
					zone = "effort";
				}
				if (type === "search") zone = "model";
				if (type === "apply") apply(end);
			},
			scroll(delta) {
				zone = "model";
				highlight(index + delta);
			},
			input(k, end) {
				if (matchesKey(k, "escape")) return end();
				if (matchesKey(k, "enter")) return apply(end);
				if (matchesKey(k, "tab") || matchesKey(k, "shift+tab")) {
					const order: Action[] = ["provider", "model", "effort"];
					zone = order[(order.indexOf(zone) + (matchesKey(k, "tab") ? 1 : 2)) % 3];
					return;
				}
				if (matchesKey(k, "up") || matchesKey(k, "down")) {
					if (zone !== "effort") zone = "model";
					return step(matchesKey(k, "up") ? -1 : 1);
				}
				if ((zone !== "model" || !search.getValue()) && (matchesKey(k, "left") || matchesKey(k, "right"))) {
					if (zone === "model") zone = "provider";
					return step(matchesKey(k, "left") ? -1 : 1);
				}
				const old = search.getValue();
				search.handleInput(k);
				if (old !== search.getValue()) {
					zone = "model";
					filter(search.getValue() ? models[index] : current);
				}
			},
			render(width, height, hover) {
				const p = new Panel(theme, width, hover);
				p.header("  " + tr("模型与思考", "Model & reasoning"));
				function strip(kind: string, labels: string[], selected: number, focus: boolean) {
					const room = p.inner - 2;
					const total = labels.reduce((n, x) => n + visibleWidth(x) + 2, 0);
					const shown =
						total > room ? Math.min(labels.length, Math.max(1, Math.floor((room - 4) / 12))) : labels.length;
					const start = windowStart(selected, labels.length, shown);
					const left = start > 0,
						right = start + shown < labels.length;
					let text = focus ? p.hot("› ") : "  ";
					const chip = (key: string, label: string, on = false) => {
						text += p.chip(key, label, visibleWidth(text), on);
					};
					if (left) chip(kind === "bank" ? "move:-1" : "level:" + (start - 1), "‹ ");
					const n = Math.min(shown, labels.length);
					const budget = room - (left ? 2 : 0) - (right ? 2 : 0);
					for (let i = start; i < start + n; i++) {
						const size = total > room ? Math.max(1, Math.floor(budget / n) - 2) : visibleWidth(labels[i]);
						chip(kind + ":" + i, " " + truncateToWidth(clean(labels[i]), size) + " ", i === selected);
					}
					if (right) chip(kind === "bank" ? "move:1" : "level:" + (start + n), " ›");
					p.line(text);
				}
				strip("bank", providers, provider, zone === "provider");
				search.focused = zone === "model";
				p.hit("search", 0, p.inner);
				p.line(search.render(p.inner)[0]);
				const count = Math.max(
					1,
					Math.min(7, Math.max(3, all.filter((m) => m.provider === providers[provider]).length), height - 10),
				);
				const start = windowStart(index, models.length, count);
				for (let i = start; i < start + count; i++) {
					const m = models[i];
					if (!m) {
						p.line(!models.length && i === 0 ? p.dim(tr("无匹配模型", "No matches")) : "");
						continue;
					}
					const duplicate = models.some((v) => v !== m && v.name === m.name);
					p.row(
						"model:" + i,
						(same(m, current) ? "✓ " : "  ") + clean(m.name || m.id),
						i === index,
						duplicate ? truncateToWidth(clean(m.id), Math.floor(p.inner / 3)) : m.reasoning ? "" : "",
					);
				}
				p.rule();
				const values = levels();
				if (values.length > 1) strip("level", values, values.indexOf(level), zone === "effort");
				else p.line(p.dim(tr("无可选思考等级", "No adjustable effort")));
				p.finish(
					(models.length ? index + 1 + "/" + models.length + "   " : "") +
						tr("Tab 切换   Esc 取消", "Tab switch   Esc cancel"),
					models.length ? tr(" ✓ 应用 ↵ ", " ✓ Apply ↵ ") : undefined,
				);
				return p;
			},
		};
	});
}

export function modelControls(pi: ExtensionAPI, ctx: ExtensionContext, refresh: () => void) {
	let pending = false;
	const open = async (action: Action) => {
		if (pending) return;
		if (!ctx.isIdle())
			return ctx.ui.notify(tr("请等当前回答结束后再调整", "Wait for the active turn to finish"), "info");
		pending = true;
		try {
			const original = ctx.model,
				level = pi.getThinkingLevel(),
				session = ctx.sessionManager.getSessionId();
			const available = () =>
				ctx.scopedModels.length ? ctx.scopedModels.map((e) => e.model) : ctx.modelRegistry.getAvailable();
			const models = available();
			if (!models.length) return ctx.ui.notify(tr("暂无可用模型", "No models available"), "info");
			if (original && !models.some((m) => same(m, original))) {
				ctx.ui.notify(
					tr("当前模型不在列表，请用 /model 重新选择", "Current model is outside the list. Use /model."),
					"info",
				);
				return;
			}
			const chosen = await chooseModel(ctx, models, original, level, action);
			if (!chosen) return;
			const target = available().find((m) => same(m, chosen.model));
			const valid = () => ctx.isIdle() && session === ctx.sessionManager.getSessionId();
			if (!target || !valid() || !same(original, ctx.model) || pi.getThinkingLevel() !== level) {
				ctx.ui.notify(
					tr("会话或参数已变化，请重新选择", "Session or model changed. Reopen the picker."),
					"info",
				);
				return;
			}
			if (!same(target, original) && !(await pi.setModel(target))) {
				ctx.ui.notify(tr("切换失败，请检查模型凭据", "Switch failed. Check credentials."), "warning");
				return;
			}
			if (
				valid() &&
				same(ctx.model, target) &&
				getSupportedThinkingLevels(target).includes(chosen.level) &&
				chosen.level !== pi.getThinkingLevel()
			)
				pi.setThinkingLevel(chosen.level);
		} catch (error) {
			ctx.ui.notify(String(error), "error");
		} finally {
			pending = false;
			refresh();
		}
	};
	return Object.assign(open, { hover: undefined as Action | undefined });
}
