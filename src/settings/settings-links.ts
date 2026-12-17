import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { OpenTuiConfig } from "../../open-tui/extensions/open-tui/config.ts";
import type { TidyConfig } from "../../tidy/src/config.ts";
import type { SettingValue } from "../../tidy/src/settings-popup.ts";

// Independent extension entry points, scoped to the host's current event bus.
// Request live handles when opening the panel, never keep them across reloads.
export type SettingsPopup = (ctx: ExtensionContext, nested: boolean) => Promise<void>;
export type SettingsLinks = {
	panels?: Record<string, SettingsPopup>;
	editor?: {
		getConfig(): OpenTuiConfig;
		onConfigChanged(config: OpenTuiConfig): void;
	};
	tidy?: {
		config: TidyConfig;
		value(id: keyof TidyConfig): SettingValue;
		change(id: keyof TidyConfig, step: number, ctx: ExtensionContext): boolean;
	};
};
export function provideSettings(pi: ExtensionAPI, supply: () => SettingsLinks) {
	pi.events?.on("pi-skin:settings", (request) => {
		if (typeof request === "function") request(supply());
	});
}
export function settingsLinks(pi: ExtensionAPI) {
	const registered: Record<string, SettingsPopup> = {};
	const links: SettingsLinks = { panels: registered };
	pi.events?.emit("pi-skin:settings", ({ panels, ...part }: SettingsLinks) => {
		Object.assign(links, part);
		Object.assign(registered, panels);
	});
	return links;
}
