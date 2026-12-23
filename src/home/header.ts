import { compatible, warnIfUnsupported } from "../integrations/pi.ts";
import { attachWheel, isHerdrApp } from "../integrations/herdr.ts";
import { foxRenderer } from "./fox/render.ts";
import { stills } from "./fox/art.ts";
import { foxMotion, rest } from "./fox/motion.ts";
import { landing, hitAt, type Hit } from "./landing.ts";
import { sceneCache } from "./scenery.ts";
import { paletteFor, watchPalette } from "../theme/palette.ts";
import { logoSweep } from "./logo.ts";
import { homeMenu } from "./home.ts";
import { getCapabilities, getImageDimensions, type TuiMouseEvent } from "@earendil-works/pi-tui";
import { localImage, thumbnail } from "../images/sources.ts";
import { adjustPortrait, adjustNav } from "./placement.ts";
import { panelPreview, portraitArt, portraitFrames, portraitPlayer } from "./portrait.ts";
import { prefs, overlays } from "../settings/preferences.ts";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { config } from "../settings/config.ts";

export function installHeader(pi: ExtensionAPI, options: ReturnType<typeof config>, images: boolean) {
	const menu = homeMenu(pi, options.homeSlots);
	let owned = false;
	let stopMotion: (() => void) | undefined;
	pi.on("agent_start", () => stopMotion?.());
	pi.on("session_start", (_, ctx) => {
		warnIfUnsupported(ctx);
		if (ctx.mode !== "tui" || !ctx.hasUI || options.header === false) return;
		const open = config("open-tui.json");
		if (
			pi.getCommands().some((c) => c.name === "open-tui") &&
			open.enabled !== false &&
			open.header !== false
		)
			return;
		ctx.ui.setHeader((tui, theme) => {
			let hits: Hit[] = [],
				hover: string | undefined,
				mottoIndex = 0;
			const scene = sceneCache();
			const herdr = isHerdrApp();
			const wheel = compatible && herdr && options.herdrWheel !== false ? attachWheel(tui) : undefined;
			const palette = watchPalette(tui, herdr ? ctx.ui : undefined);
			// Pi only delivers moves to the component under the cursor. Drop the
			// previous highlight even if the next event lands in a different widget.
			const unlisten = ctx.ui.onTerminalInput?.((data) => {
				if (hover && (data.includes("\x1b[<") || data === "\x1b[O")) {
					hover = undefined;
					tui.requestRender();
				}
				return undefined;
			});
			const sweep = logoSweep(() => tui.requestRender());
			let fresh = !ctx.sessionManager.getBranch().some((entry) => entry.type === "message");
			let intro = fresh && prefs.logoAnimation;
			const avatar =
				images && getCapabilities().images && typeof options.picture === "string"
					? localImage(options.picture)
					: undefined;
			const size = avatar && getImageDimensions(avatar.data, avatar.mimeType);

			const frames = avatar ? portraitFrames(avatar, fresh && options.portraitFrames) : [];
			const player = portraitPlayer(frames, () => tui.requestRender());
			const fox = foxRenderer();
			const preview = foxRenderer();
			const usePixels = () => images && prefs.portraitSource === "fox";
			const motion = foxMotion(() => tui.requestRender());
			let still = 0;
			const usingFox = () => prefs.showPortrait && prefs.portraitSource !== "custom";
			let small = avatar && thumbnail(avatar, 16, 7);
			let side = avatar && thumbnail(avatar, 28, 13);
			let previewRequested = false;
			const signatures: string[] = (
				Array.isArray(options.signatures) ? options.signatures : [options.signature]
			).filter((s: unknown) => typeof s === "string" && s.trim());
			if (!signatures.length) signatures.push("Ready when you are.", "One idea at a time.", "Make it yours.");
			const clean = (s: string) => s.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
			const signature = () => (prefs.showSignature ? clean(signatures[mottoIndex]) : "");
			function homeArt(width: number, height: number) {
				let art;
				if (usingFox() && width >= 42 && height >= 22) {
					art = fox.render(
						theme,
						prefs.portraitSource === "fox"
							? { pose: motion.pose, graphics: images }
							: { still: stills[still] },
						width - 21,
						height - 10,
					);
				} else if (prefs.showPortrait && !usingFox() && size && width >= 24 && height >= 24) {
					art = portraitArt(frames[player.index].image, size, width, height, prefs);
				} else if (prefs.scenery && width >= 57 && height >= 24) {
					art = { lines: scene(theme, false, paletteFor(tui)), width: 36, image: false };
				}

				return art;
			}
			function renderHome(
				width: number,
				height: number,
				art: Parameters<typeof landing>[1]["art"],
				editing = false,
				nav = prefs.homeNav,
			) {
				return landing(theme, {
					width,
					height,
					art,
					nav,
					fresh: editing || fresh,
					slots: [...menu.slots, "Exit"],
					signature: signature(),
					color: prefs.color,
					frame: editing ? -1 : sweep.frame,
					terminal: paletteFor(tui),
					hover: editing ? undefined : hover,
					localize: true,
					updates: menu.count,
					unread: menu.unread,
				});
			}
			const adjust = size
				? (ctx: ExtensionContext) =>
						adjustPortrait(ctx, (width, height, position) =>
							renderHome(width, height, portraitArt(frames[0].image, size, width, height, position), true),
						)
				: undefined;
			menu.attach(
				tui,
				(compact) => {
					if (!prefs.showPortrait || getCapabilities().images !== "kitty") return;
					if (usingFox()) {
						if (!usePixels()) return;
						const art = preview.render(
							theme,
							{ pose: rest, graphics: true },
							compact ? 16 : 28,
							compact ? 7 : 13,
						);
						return art.image ? art.lines : undefined;
					}
					if (avatar && size && !previewRequested) {
						previewRequested = true;
						void panelPreview(avatar, size).then((pic) => {
							if (pic === avatar) return;
							small = thumbnail(pic, 16, 7);
							side = thumbnail(pic, 28, 13);
						});
					}
					return compact ? small?.render(18) : side?.render(30);
				},
				adjust,
				(ctx) => adjustNav(ctx, (w, h, nav) => renderHome(w, h, homeArt(w, h), true, nav)),
			);

			stopMotion = () => {
				intro = fresh = false;
				sweep.stop();
				player.stop();
				motion.stop();
				fox.release();
				frames.splice(1);
				tui.requestRender();
			};
			return {
				invalidate() {
					small?.invalidate();
					palette.invalidate();
					wheel?.sync();
					side?.invalidate();
					for (const frame of frames) frame.image.invalidate();
				},
				dispose() {
					unlisten?.();
					palette.dispose();
					wheel?.dispose();
					motion.stop();
					player.stop();
					sweep.stop();
					menu.attach();
				},
				handleMouse(event: TuiMouseEvent) {
					const key = hitAt(hits, event.x, event.y);
					if (event.type === "move" && key !== hover) {
						hover = key;
						return { handled: true, render: true };
					}
					if (
						!key ||
						event.type !== "click" ||
						event.button !== "left" ||
						event.shift ||
						event.ctrl ||
						event.alt
					)
						return;
					if (key === "motto") mottoIndex = (mottoIndex + 1) % signatures.length;
					else if (key === "logo") {
						palette.refresh();
						sweep.play();
					} else if (key === "art") {
						if (usingFox() && prefs.portraitSource === "characters") still = (still + 1) % stills.length;
						else if (usingFox()) motion.click();
						else player.click();
					} else {
						hover = undefined;
						void menu.open(key, ctx);
					}
					return { handled: true, render: true };
				},
				render(width) {
					const height = tui.terminal.rows;
					if (menu.busy || overlays.size) {
						motion.stop();
						hits = [];
						hover = undefined;
						return [];
					}
					if (intro && width >= 18 && height >= 18) {
						intro = false;
						sweep.play();
					}
					const art = homeArt(width, height);
					const view = renderHome(width, height, art);
					hits = view.hits;
					const visible = hits.some((h) => h.key === "art");
					if (usingFox() && visible)
						motion.auto(fresh && prefs.portraitAuto && prefs.portraitSource === "fox");
					else {
						motion.stop();
						if (prefs.portraitAuto && visible) player.show();
					}
					return view.lines;
				},
			};
		});
		owned = true;
	});
	pi.on("session_shutdown", (_, ctx) => {
		stopMotion?.();
		stopMotion = undefined;
		if (owned) ctx.ui.setHeader(undefined);
		owned = false;
	});
}
