import {
	DefaultPackageManager,
	getAgentDir,
	SettingsManager,
	VERSION,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { readFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { clean } from "../settings/preferences.ts";

export type PackageTarget = {
	source: string;
	name: string;
	version?: string;
	pinned: boolean;
	kind: "npm" | "Git" | "Local" | "Patched";
	managed?: { key: string; path: string };
	aliases?: string[];
};
const manager = () => join(getAgentDir(), "local/.pi-extensions/manager");
function metadata(path: string) {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return undefined;
	}
}
function version(path?: string) {
	const value = path && metadata(join(path, "package.json"))?.version;
	return typeof value === "string" ? clean(value) : undefined;
}

// Configured sources include packages with no commands. Pi's loader supplies the
// active standalone paths, including tools and hooks with no slash command.
export function packageTargets(
	entries: ReturnType<DefaultPackageManager["listConfiguredPackages"]>,
	loaded: string[] = [],
) {
	const targets = new Map<string, PackageTarget>();
	const inventory = metadata(join(manager(), "inventory.json")) ?? {};
	const local = (source: string, path: string, user: boolean) => {
		const rel = relative(getAgentDir(), path);
		const suite = user && /^local\/pi-skin(?:\/(?:open-tui|tidy))?$/.test(rel);
		const location = suite ? "local/pi-skin" : rel;
		const key = user ? Object.keys(inventory).find((id) => inventory[id]?.path === location) : undefined;
		const record = key ? inventory[key] : undefined;
		const managed =
			record?.path === location &&
			["Git", "Local", "Patched"].includes(record.kind) &&
			typeof record.version === "string";
		const id = suite ? "suite" : path;
		const prev = targets.get(id);
		if (prev) {
			(prev.aliases ??= []).push(source);
			return;
		}
		targets.set(id, {
			name: suite ? "Pi Skin" : clean(basename(path).replace(/\.[cm]?[jt]s$/, "")),
			source,
			kind: managed ? record.kind : "Local",
			pinned: true,
			version: managed ? clean(record.version) : version(suite ? join(getAgentDir(), location) : path),
			managed: managed && key ? { key, path: location } : undefined,
		});
	};
	for (const { source, installedPath, scope } of entries) {
		const npm = /^npm:((?:@[^/]+\/)?[^@]+)(?:@(.+))?$/.exec(source);
		const git = /^(?:git:|https?:\/\/|git@|ssh:\/\/)/.test(source);
		if (!npm && !git) {
			local(source, installedPath ?? resolve(getAgentDir(), source), scope === "user");
			continue;
		}
		const path = source
			.replace(/^git:(?!\/\/)/, "")
			.replace(/^(?:https?|ssh|git):\/\//, "")
			.replace(/^[^/]*@/, "")
			.replace(":", "/");
		const name = npm ? npm[1] : path.split(/[?#@]/)[0].replace(/\.git$/, "");
		const pinned = npm ? /^v?\d+\.\d+\.\d+(?:[-+].*)?$/.test(npm[2] ?? "") : /[@#]/.test(path);
		if (!targets.has(name))
			targets.set(name, {
				source,
				name: clean(name),
				version: version(installedPath),
				pinned,
				kind: npm ? "npm" : "Git",
			});
	}
	for (const file of loaded) {
		if (!isAbsolute(file)) continue;
		const sub = relative(join(getAgentDir(), "extensions"), file);
		const path = sub.startsWith("../")
			? /^index\.[cm]?[jt]s$/.test(basename(file))
				? dirname(file)
				: file
			: join(getAgentDir(), "extensions", sub.split("/")[0]);
		local(path, path, true);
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
