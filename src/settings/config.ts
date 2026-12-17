import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const file = () => join(getAgentDir(), "pi-skin.json");
export function readConfig() {
	const path = file();
	const data = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
	if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Invalid pi-skin.json");
	return data;
}

export function updateConfig(patch: Record<string, unknown>) {
	const path = file(),
		current = readConfig();
	if (patch.betterRender)
		patch = { ...patch, betterRender: { ...current.betterRender, ...(patch.betterRender as object) } };
	const tmp = path + "." + crypto.randomUUID() + ".tmp";
	writeFileSync(tmp, JSON.stringify({ ...current, ...patch }, null, 2) + "\n", { mode: 0o600, flag: "wx" });
	renameSync(tmp, path);
}

export function config(file: "settings.json" | "pi-skin.json" | "open-tui.json") {
	try {
		if (file === "pi-skin.json") return readConfig();
		const data = JSON.parse(readFileSync(join(getAgentDir(), file), "utf8"));
		return data && typeof data === "object" ? data : {};
	} catch {
		return {};
	}
}
