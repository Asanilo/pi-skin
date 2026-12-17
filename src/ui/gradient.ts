import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Input, matchesKey, parseColor } from "@earendil-works/pi-tui";
import { Panel, showPanel } from "./picker.ts";
import { prefs, savePreferences, tr, validHex } from "../settings/preferences.ts";

export type Endpoint = "gradientStart" | "gradientEnd";
export const endpointName = (key: Endpoint) =>
	key === "gradientStart" ? tr("渐变起点", "Start color") : tr("渐变终点", "End color");

export async function editColor(ctx: ExtensionContext, key: Endpoint) {
	const swatches = ["#9384DB", "#F1A3C6", "#FFBB88", "#F1D881", "#98E4D0", "#7BB9F6", "#D6C6FF", "#E7EDF6"];
	await showPanel<void>(
		ctx,
		false,
		(_, theme) => {
			const input = new Input({ prompt: "#", placeholder: prefs[key].slice(1) });
			input.focused = true;
			const value = () => "#" + input.getValue().trim().replace(/^#/, "").toUpperCase();
			function save(end: () => void) {
				const hex = value();
				if (!validHex(hex)) return;
				savePreferences({ [key]: hex, paletteMode: "custom" });
				end();
			}
			return {
				input(data, end) {
					if (matchesKey(data, "escape")) return end();
					if (matchesKey(data, "enter")) return save(end);
					input.handleInput(data);
				},
				click(id, end) {
					if (id === "save") return save(end);
					if (validHex(id)) input.setValue(id.slice(1));
				},
				render(width, height, hover) {
					const p = new Panel(theme, width, hover, "borderMuted");
					p.header(endpointName(key));
					const hex = value();
					const paint = (color: string) => theme.style("██", { fg: parseColor(color) });
					p.line(input.render(Math.max(1, p.inner - 4))[0], validHex(hex) ? paint(hex) : p.dim(" ·"));
					const count = Math.max(1, Math.floor(p.inner / 4));
					for (let start = 0; start < swatches.length && p.y + 2 < height; start += count)
						p.line(
							swatches
								.slice(start, start + count)
								.map((color, i) => {
									p.hit(color, i * 4, 4);
									return (hover === color || hex === color ? "›" : " ") + paint(color) + " ";
								})
								.join(""),
						);
					const button = tr("Enter 保存", "Enter save");
					p.line(
						validHex(hex) ? p.chip("save", button, 0) : p.dim("#RRGGBB"),
						p.dim(tr("Esc 返回", "Esc back")),
					);
					p.rule("bottom");
					return { lines: p.lines, hits: p.hits };
				},
			};
		},
		() => 40,
	);
}
