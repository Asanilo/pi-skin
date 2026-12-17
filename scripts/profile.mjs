// Only setup and removal touch configuration. Deployments swap code alone.
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readFileSync,
	renameSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual as same } from "node:util";
import { randomUUID } from "node:crypto";

const [mode, agent, backup] = process.argv.slice(2);
const live = join(agent, "local/pi-skin");
const receipt = "local/.pi-skin-install.json";
const local = ["./local/pi-skin/open-tui", "./local/pi-skin/tidy", "./local/pi-skin"];
const paths = local.map((p) => resolve(agent, p));
const source = (p) => (typeof p === "string" ? p : p?.source);
const managed = (p) => paths.includes(resolve(agent, source(p)));
const upstream = (p) => /^npm:pi-(open-tui|tidy|better-render)(@|$)/.test(source(p));
const originals = new Map();
function read(name) {
	const file = join(agent, name);
	const entry = lstatSync(file, { throwIfNoEntry: false });
	if (!entry) return {};
	if (!entry.isFile()) throw Error("Expected regular file: " + file);
	const raw = readFileSync(file, "utf8");
	const data = JSON.parse(raw);
	if (!data || typeof data !== "object" || Array.isArray(data)) throw Error("Invalid " + file);
	originals.set(name, raw);
	return data;
}
const settings = read("settings.json");
const packages = settings.packages ?? [];
if (!Array.isArray(packages) || packages.some((p) => typeof source(p) !== "string"))
	throw Error("Invalid packages");
const changes = {};
if (mode === "install" || mode === "activate") {
	if ((mode === "install" && existsSync(live)) || existsSync(join(agent, receipt)) || packages.some(managed))
		throw Error("Already configured. Use npm run deploy for upgrades.");
	const open = read("open-tui.json");
	const skin = read("pi-skin.json");
	const saved = { packages: settings.packages, keys: {} };
	function patch(name, data, fields) {
		saved.keys[name] = {};
		for (const [key, value] of Object.entries(fields)) {
			saved.keys[name][key] = { before: data[key], value };
			data[key] = value;
		}
		changes[name] = data;
	}
	patch("open-tui.json", open, { enabled: true, header: false, inlineFooter: true });
	if (!originals.has("pi-skin.json")) changes["pi-skin.json"] = { language: "en", portraitSource: "fox" };
	else if (skin.header === false) patch("pi-skin.json", skin, { header: true });
	patch("settings.json", settings, { theme: "pi-slate", quietStartup: "header", tuiMode: "fullscreen" });
	settings.packages = [...packages.filter((p) => !upstream(p)), ...local];
	changes[receipt] = saved;
} else {
	if (
		read("local/pi-skin/package.json").name !== "pi-skin" ||
		!paths.every((path) => packages.some((p) => resolve(agent, source(p)) === path))
	)
		throw Error("Target is not the configured local Pi Skin suite");
	if (mode === "uninstall") {
		const saved = read(receipt);
		if (!saved.keys)
			throw Error("No setup receipt. Remove manually configured package paths in settings.json.");
		for (const [name, keys] of Object.entries(saved.keys)) {
			if (!["settings.json", "open-tui.json", "pi-skin.json"].includes(name))
				throw Error("Invalid setup receipt");
			const data = name === "settings.json" ? settings : read(name);
			for (const [key, { before, value }] of Object.entries(keys))
				if (same(data[key], value)) data[key] = before;
			changes[name] = data;
		}
		const rest = packages.filter((p) => !managed(p));
		const prior = saved.packages ?? [];
		if (
			same(
				rest,
				prior.filter((p) => !upstream(p)),
			)
		)
			settings.packages = saved.packages;
		else {
			for (const [i, p] of prior.entries())
				if (upstream(p) && !rest.some((q) => source(q).split("@")[0] === source(p).split("@")[0]))
					rest.splice(i, 0, p);
			settings.packages = rest;
		}
		changes[receipt] = null;
	}
}

function replace(name, raw) {
	const file = join(agent, name);
	if (raw === undefined) {
		if (existsSync(file)) unlinkSync(file);
		return;
	}
	const tmp = file + "." + randomUUID() + ".tmp";
	writeFileSync(tmp, raw, { mode: 0o600, flag: "wx" });
	renameSync(tmp, file);
}
if (backup) {
	mkdirSync(backup, { mode: 0o700 });
	for (const [name, raw] of originals)
		if (name in changes) writeFileSync(join(backup, name.split("/").pop()), raw, { mode: 0o600 });
	const written = [];
	try {
		for (const [name, data] of Object.entries(changes)) {
			replace(name, data === null ? undefined : JSON.stringify(data, null, 2) + "\n");
			written.push(name);
		}
	} catch (e) {
		for (const name of written.reverse()) replace(name, originals.get(name));
		throw e;
	}
}
