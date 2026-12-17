import { loadThemeFromPath } from "../node_modules/@earendil-works/pi-coding-agent/dist/modes/interactive/theme/theme.js";
import { stripTerminalSequences, visibleWidth, type Component } from "@earendil-works/pi-tui";
import assert from "node:assert/strict";
export const theme = loadThemeFromPath("themes/pi-slate.json", "truecolor");
export function harness() {
	let view: (Component & { dispose?(): void }) | undefined;
	const terminal = { rows: 38, columns: 120 };
	const ui = {
		theme,
		custom(factory: Function) {
			return new Promise((resolve) => {
				view = factory({ terminal, requestRender() {} }, theme, {}, (value: unknown) => {
					view?.dispose?.();
					view = undefined;
					resolve(value);
				});
			});
		},
	};
	function lines() {
		const l = view!.render(terminal.columns);
		assert.ok(l.every((s) => visibleWidth(s) <= terminal.columns));
		assert.ok(l.length <= terminal.rows - 7);
		return l.map(stripTerminalSequences);
	}
	function click(text: string) {
		const data = lines(),
			y = data.findIndex((l) => l.includes(text));
		assert.ok(y >= 0, text + " missing in " + data.join("\n"));
		const x = visibleWidth(data[y].slice(0, data[y].indexOf(text)));
		for (const type of ["press", "click"]) view!.handleMouse!({ x, y, type, button: "left" } as any);
	}
	return { ui, terminal, lines, click, key: (s: string) => view!.handleInput!(s) };
}
