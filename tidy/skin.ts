import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { provideSettings, type SettingsPopup } from "../src/settings/settings-links.ts";
import { parseConfig, readRawTidySettings, saveTidySettings, type TidyConfig } from "./src/config.ts";
import { TIDY_SETTINGS } from "./src/settings-popup.ts";

export function connectSettings(
	pi: ExtensionAPI,
	apply: (config: TidyConfig, ctx: ExtensionContext) => boolean,
	open: SettingsPopup,
) {
	provideSettings(pi, () => {
		let raw = readRawTidySettings();
		const specs = new Map(TIDY_SETTINGS.map((s) => [s.id, s]));
		return {
			panels: { tidy: open },
			tidy: {
				config: parseConfig(raw),
				value(id) {
					return specs.get(id)!.readInitial(raw, this.config);
				},
				change(id, step, ctx) {
					const spec = specs.get(id)!;
					const current = this.value(id);
					const options = spec.choices(current);
					const next = options[(options.indexOf(current) + step + options.length) % options.length];
					const patch = {};
					spec.writePatch(patch, next);
					this.config = saveTidySettings(patch);
					raw = readRawTidySettings();
					return apply(this.config, ctx);
				},
			},
		};
	});
}
