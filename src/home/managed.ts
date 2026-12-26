import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { clean, tr } from "../settings/preferences.ts";
import type { PackageTarget } from "./update-sources.ts";

type Status = "current" | "ready" | "review" | "modified" | "host" | "conflict" | "error";
export type Report = { ref: string; items: Record<string, { status: Status; version?: string }> };

export function hint(status?: Status) {
	switch (status) {
		case "review":
			return tr("上游有新版 · 等待总仓适配", "New upstream · awaiting review");
		case "modified":
			return tr("本地文件有改动 · 已保护", "Local edits · update blocked");
		case "host":
			return tr("需要匹配的 Pi 版本", "Requires matching Pi version");
		case "conflict":
			return tr("补丁检查失败 · 保留当前版本", "Patch check failed · kept installed version");
		case "error":
			return tr("检查失败，请重试", "Check failed · retry");
	}
}

// Only a helper installed in this user profile can update local sources. Never
// execute a command, URL, or checkout provided by a project or a display label.
export async function managedAction(pi: ExtensionAPI, item?: PackageTarget, report?: Report) {
	const agent = getAgentDir();
	const command = join(agent, "local/.pi-extensions/manager/scripts/panel.mjs");
	const target = item?.managed;
	if (item && (!target || report?.items[target.path]?.status !== "ready"))
		throw Error("Not eligible for update");
	const args = target ? ["update", agent, target.key, report!.ref] : ["check", agent];
	const response = await pi.exec(process.execPath, [command, ...args], {
		cwd: agent,
		timeout: target ? 900000 : 240000,
		maxBuffer: 1048576,
	});
	if (response.code !== 0 || response.killed || response.truncated)
		throw Error(
			clean(response.stderr.trim().split("\n").at(-1) ?? "") ||
				tr("总仓操作失败", "Collection operation failed"),
		);
	const data = JSON.parse(response.stdout.trim().split("\n").at(-1)!);
	if (target) {
		if (data.updated !== target.path) throw Error("Unexpected update result");
		return;
	}
	if (!/^[0-9a-f]{40}$/.test(data.ref) || !data.items || typeof data.items !== "object")
		throw Error("Invalid collection report");
	return data as Report;
}
