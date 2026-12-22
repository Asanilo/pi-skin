import { Changelogs, type StartupNotes } from "./changelog.ts";
import { compatible } from "../integrations/pi.ts";
import { modelControls } from "../../open-tui/extensions/open-tui/model-controls.ts";
import { existsSync } from "node:fs";
import {
	InteractiveMode,
	type ExtensionAPI,
	type ExtensionContext,
	type ExtensionCommandContext,
} from "@earendil-works/pi-coding-agent";
import type { Menu } from "../settings/settings-pages.ts";
import { openHome, type Result } from "./home-panel.ts";
import { updateCount, updateRunning } from "./update.ts";
import { savePreferences, tr } from "../settings/preferences.ts";
import type { TUI } from "@earendil-works/pi-tui";

type HomeScreen = TUI & { getFocusedComponent?(): { onSubmit?: (text: string) => unknown } | null };
const defaults = ["Resume", "Skills", "Extensions", "Settings"];
const choices = [...defaults, "Commands", "Prompts", "Models"];
export function homeSlots(value: unknown): string[] {
	if (!Array.isArray(value) || value.length !== 4) return [...defaults];
	// Preserve the position of the old shortcut without rewriting the user's configuration.
	const slots = value.map((key) => (key === "Update" ? "Extensions" : key));
	return new Set(slots).size === 4 && slots.every((key) => choices.includes(key)) ? slots : [...defaults];
}

export function replaceSlot(slots: string[], index: number, next: string) {
	const result = [...slots];
	const old = slots.indexOf(next);
	if (old >= 0) result[old] = slots[index];
	result[index] = next;
	return homeSlots(result);
}

export function homeMenu(pi: ExtensionAPI, initial: unknown) {
	let slots = homeSlots(initial);
	let screen: HomeScreen | undefined;
	let busy = false;

	let picture: ((compact: boolean) => readonly string[] | undefined) | undefined;
	const updates: string[] = [];
	const news = new Changelogs();
	const menu: Menu = {
		news,
		get slots() {
			return slots;
		},
		choices,
		updates,
		swap(index: number, name: string) {
			const next = replaceSlot(slots, index, name);
			savePreferences({ homeSlots: next });
			slots = next;
		},
	};
	// Only command contexts have switchSession. Hand off the current selection
	// without putting a session path (or text from the session) in input history.
	let pending: { file: string; from: string } | undefined;
	async function resume(file: string, ctx: ExtensionCommandContext) {
		if (!ctx.isIdle() || ctx.ui.getEditorText())
			return ctx.ui.notify(tr("请先处理当前草稿或任务", "Finish the current draft or turn first"), "info");
		if (!existsSync(file))
			return ctx.ui.notify(tr("会话已移走或删除", "Session file no longer exists"), "warning");
		await ctx.switchSession(file);
	}
	pi.registerCommand("skin-resume", {
		description: tr("浏览并恢复会话", "Browse and restore sessions"),
		async handler(_, ctx) {
			const item = pending;
			pending = undefined;
			if (!item) return open("Resume", ctx);
			if (item.from === ctx.sessionManager.getSessionId()) await resume(item.file, ctx);
		},
	});
	async function launch(result: Result, ctx: ExtensionContext) {
		if ("models" in result) return modelControls(pi, ctx, () => screen?.requestRender())("model");
		const draft = ctx.ui.getEditorText();
		if ("insert" in result) {
			ctx.ui.setEditorText(result.insert + " " + draft);
			return;
		}
		if (!ctx.isIdle() || draft) {
			ctx.ui.notify(
				tr("请先处理草稿并等待任务结束", "Finish the active turn and clear the draft first"),
				"info",
			);
			return;
		}
		const editor = screen?.getFocusedComponent?.();
		if ("session" in result) {
			if ("switchSession" in ctx) return resume(result.session, ctx as ExtensionCommandContext);
			if (typeof editor?.onSubmit !== "function")
				return ctx.ui.notify(
					tr("请使用 /skin-resume 恢复会话", "Use /skin-resume to restore a session"),
					"info",
				);
			const selection = { file: result.session, from: ctx.sessionManager.getSessionId() };
			pending = selection;
			try {
				await editor.onSubmit("/skin-resume");
			} catch (e) {
				if (pending === selection) pending = undefined;
				throw e;
			}
			return;
		}
		if (typeof editor?.onSubmit === "function") await editor.onSubmit(result.command);
		else ctx.ui.setEditorText(result.command);
	}
	async function open(key: string, ctx: ExtensionContext) {
		if (busy || !ctx.hasUI || ctx.mode !== "tui") return;
		if (key === "Exit") {
			if (updateRunning(menu) || !ctx.isIdle() || ctx.hasPendingMessages() || ctx.ui.getEditorText()) {
				ctx.ui.notify(
					tr("请先处理草稿或等待任务结束", "Finish your draft or wait for the current task"),
					"info",
				);
				return;
			}
			ctx.shutdown();
			return;
		}
		busy = true;
		screen?.requestRender?.();
		let result: Result | undefined;
		try {
			if (key === "Models") result = { models: true };
			else result = await openHome(ctx, pi, menu, key, picture);
		} catch (error) {
			ctx.ui.notify(String(error), "error");
		} finally {
			busy = false;
			screen?.requestRender?.();
		}
		if (result)
			try {
				await launch(result, ctx);
			} catch (error) {
				ctx.ui.notify(String(error), "error");
			}
	}
	pi.registerCommand("skin-settings", {
		description: tr("统一设置 · 首页与快捷入口", "Settings · home and shortcuts"),
		handler: async (_, ctx) => open("Settings", ctx),
	});
	// Keep the host's update checks and errors intact. Redirect each successful
	// notice only while this TUI has a visible Extensions entry.
	let restore: (() => void) | undefined;
	return {
		get slots() {
			return slots;
		},
		get busy() {
			return busy;
		},
		get unread() {
			return news.any;
		},
		get count() {
			return updateCount(menu);
		},
		attach(
			tui?: TUI,
			avatar?: typeof picture,
			adjust?: Menu["adjustPortrait"],
			adjustNav?: Menu["adjustNav"],
		) {
			menu.adjustPortrait = adjust;
			menu.adjustNav = adjustNav;
			restore?.();
			restore = undefined;
			screen = tui;
			pending = undefined;
			picture = avatar;
			if (!tui || !compatible) return;
			type Notices = StartupNotes & {
				showLoadedResources(options: unknown): void;
				ui: TUI;
				showPackageUpdateNotification(names: string[]): void;
				showNewVersionNotification(release: NonNullable<Menu["piUpdate"]>): void;
			};
			const proto = InteractiveMode.prototype as unknown as Notices;
			const packages = proto.showPackageUpdateNotification;
			const version = proto.showNewVersionNotification;
			const resources = proto.showLoadedResources;
			const canShow = (ui: TUI) => !!screen && ui === screen && slots.includes("Extensions");
			function onResources(this: Notices, options: unknown) {
				// Pi loads resources on both startup and /reload. Preserve diagnostics,
				// then claim only the startup changelogs we could save for later.
				resources.call(this, options);
				if (!canShow(this.ui) || !news.capture(this)) return;
				this.startupNoticesShown = true;
				this.ui.requestRender();
			}
			function onPackages(this: Notices, names: string[]) {
				if (!canShow(this.ui) || !Array.isArray(names)) return packages.call(this, names);
				updates.splice(0, updates.length, ...new Set(names));
				this.ui.requestRender();
			}
			function onVersion(this: Notices, release: NonNullable<Menu["piUpdate"]>) {
				if (!canShow(this.ui) || typeof release?.version !== "string") return version.call(this, release);
				menu.piUpdate = release;
				this.ui.requestRender();
			}
			if (typeof resources === "function") proto.showLoadedResources = onResources;
			if (typeof packages === "function") proto.showPackageUpdateNotification = onPackages;
			if (typeof version === "function") proto.showNewVersionNotification = onVersion;
			restore = () => {
				if (proto.showLoadedResources === onResources) proto.showLoadedResources = resources;
				if (proto.showPackageUpdateNotification === onPackages)
					proto.showPackageUpdateNotification = packages;
				if (proto.showNewVersionNotification === onVersion) proto.showNewVersionNotification = version;
			};
		},
		open,
	};
}
