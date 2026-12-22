import {
	DefaultPackageManager,
	getAgentDir,
	SettingsManager,
	VERSION,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clean } from "../settings/preferences.ts";

export type PackageTarget = { source: string; name: string; version?: string; pinned: boolean };

// Only the original configured source may be passed to `pi update --extension`.
// Never derive an install target from a display name or a notification.
export function packageTargets(entries: ReturnType<DefaultPackageManager["listConfiguredPackages"]>) {
	const targets = new Map<string, PackageTarget>();
	for (const { source, installedPath } of entries) {
		const npm = /^npm:((?:@[^/]+\/)?[^@]+)(?:@(.+))?$/.exec(source);
		const git = /^(?:git:|https?:\/\/|git@|ssh:\/\/)/.test(source);
		if (!npm && !git) continue;
		let version: string | undefined;
		if (installedPath) {
			try {
				const value = JSON.parse(readFileSync(join(installedPath, "package.json"), "utf8")).version;
				if (typeof value === "string") version = clean(value);
			} catch {
				/* Git extensions can be manifest-free. */
			}
		}
		const path = source
			.replace(/^git:(?!\/\/)/, "")
			.replace(/^(?:https?|ssh|git):\/\//, "")
			.replace(/^[^/]*@/, "")
			.replace(":", "/");
		const name = npm ? npm[1] : path.split(/[?#@]/)[0].replace(/\.git$/, "");
		const pinned = npm ? /^v?\d+\.\d+\.\d+(?:[-+].*)?$/.test(npm[2] ?? "") : /[@#]/.test(path);
		if (!targets.has(name)) targets.set(name, { source, name: clean(name), version, pinned });
	}
	return [...targets.values()];
}

export function packages(ctx: ExtensionContext) {
	const agentDir = getAgentDir();
	const settingsManager = SettingsManager.create(ctx.cwd, agentDir, {
		projectTrusted: ctx.isProjectTrusted(),
	});
	return new DefaultPackageManager({ cwd: ctx.cwd, agentDir, settingsManager, commandOutput: "capture" });
}

export async function checkPi() {
	const response = await fetch("https://pi.dev/api/latest-version", {
		headers: { Accept: "application/json" },
		signal: AbortSignal.timeout(12000),
	});
	if (!response.ok) throw Error("Pi · HTTP " + response.status);
	const { version, note } = (await response.json()) as { version?: unknown; note?: unknown };
	if (typeof version !== "string" || !/^\d+\.\d+\.\d+([+-][\w.-]+)?$/.test(version))
		throw Error("Invalid Pi version");
	return version.localeCompare(VERSION, "en", { numeric: true }) > 0
		? { version, note: typeof note === "string" ? clean(note) : undefined }
		: undefined;
}
