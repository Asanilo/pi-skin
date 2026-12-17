import { SessionManager, type ExtensionContext, type SessionInfo } from "@earendil-works/pi-coding-agent";
import { clean, tr } from "../settings/preferences.ts";

function sessionRow(s: SessionInfo, index: number) {
	const name =
		clean(s.name || "") || clean(s.firstMessage).slice(0, 240) || tr("未命名会话", "Untitled session");
	return {
		path: s.path,
		name,
		action: "resume:" + index,
		tail: s.modified.toLocaleString("sv-SE").slice(5, 16),
		info: [
			clean(s.cwd),
			s.messageCount + tr(" 条消息", s.messageCount === 1 ? " message" : " messages"),
		].join(" · "),
	};
}

// Scan only when Resume opens. Never keep full transcripts in the header.
export function sessionBrowser(ctx: ExtensionContext, repaint: () => void) {
	let records: ReturnType<typeof sessionRow>[] = [];
	let request: AbortController | undefined;
	let all = false,
		loading = false,
		failed = false;
	function close() {
		request?.abort();
		request = undefined;
		records = [];
	}
	async function load(everywhere = false) {
		close();
		all = everywhere;
		failed = false;
		loading = true;
		const controller = (request = new AbortController());
		const manager = ctx.sessionManager;
		try {
			const custom = (manager as { getCustomSessionDir?(): string | undefined }).getCustomSessionDir?.();
			const sessions = everywhere
				? await SessionManager.listAll(custom, undefined, controller.signal)
				: await SessionManager.list(manager.getCwd(), manager.getSessionDir(), undefined, controller.signal);
			if (controller.signal.aborted) return;
			const id = manager.getSessionId();
			records = sessions.filter((s) => s.id !== id).map(sessionRow);
		} catch {
			if (!controller.signal.aborted) failed = true;
		} finally {
			if (!controller.signal.aborted) {
				loading = false;
				repaint();
			}
		}
	}
	return {
		close,
		load,
		rows: () => records,
		get all() {
			return all;
		},
		path: (i: number) => records[i]?.path,
		empty: () =>
			loading
				? tr("正在读取…", "Loading…")
				: failed
					? tr("读取失败", "Could not list sessions")
					: tr("暂无匹配会话", "No sessions found"),
	};
}
