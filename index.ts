import { compatible } from "./src/integrations/pi.ts";
import { config } from "./src/settings/config.ts";
import { prefs, loadPreferences } from "./src/settings/preferences.ts";
import { installMessages } from "./src/messages/messages.ts";
import { type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import render from "./render/src/pi/index.ts";
import { state } from "./render/src/core/state.ts";
import { installImages } from "./src/images/images.ts";
import { bookmarks } from "./src/messages/bookmarks.ts";
import { installHeader } from "./src/home/header.ts";

export default function skin(pi: ExtensionAPI) {
	Object.assign(prefs, loadPreferences());
	const options = config("pi-skin.json");
	const settings = config("settings.json");
	// Never register a second renderer alongside the standalone npm package.
	const standalone = settings.packages?.some((p: any) =>
		/^npm:pi-better-render(@|$)/.test(typeof p === "string" ? p : p.source),
	);
	state.cards = options.tables !== false;
	if (compatible && !standalone && options.renderer !== false) render(pi);
	if (options.bookmarks !== false) bookmarks(pi);
	const images = settings.terminal?.showImages !== false;
	if (images && options.images !== false) installImages(pi);
	if (options.bookmarks !== false || (images && options.images !== false)) {
		const features = {
			pins: options.bookmarks !== false,
			right: settings.tidy?.userMessageAlign === "right",
			images: images && options.images !== false,
		};
		installMessages(pi, features);
		pi.events?.on("pi-skin:alignment", (align) => {
			features.right = align === "right";
		});
	}

	installHeader(pi, options, images);
}
