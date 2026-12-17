import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";

const run = promisify(execFile);
const manifest = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

// The fork package versions track the imported source, not our deployment revision.
export function baselines() {
	return {
		"pi-open-tui": manifest("../open-tui/package.json").version,
		"pi-tidy": manifest("../tidy/package.json").version,
		"pi-better-render": manifest("../package.json").dependencies["pi-better-render"],
	};
}

function version(value) {
	if (typeof value !== "string" || !/^\d+\.\d+\.\d+$/.test(value)) throw Error("需要精确的稳定版号");
	return value;
}

export async function checkUpstream(name, base, npm, diff) {
	const resultJSON = JSON.parse(await npm(["view", name + "@latest", "version", "--json"]));
	const latest = version(Array.isArray(resultJSON) && resultJSON.length === 1 ? resultJSON[0] : resultJSON);
	version(base);
	const comparison = latest.localeCompare(base, "en", { numeric: true });
	const result = {
		name,
		base,
		latest,
		status: comparison === 0 ? "一致" : comparison > 0 ? "有新版" : "本地基线较新",
	};
	if (comparison > 0 && diff) {
		// Both endpoints are published packages. Never compare against the working tree.
		result.files = (
			await npm(["diff", "--diff=" + name + "@" + base, "--diff=" + name + "@" + latest, "--diff-name-only"])
		).trim();
	}
	return result;
}

async function npm(args) {
	const { stdout } = await run(
		"npm",
		[...args, "--ignore-scripts", "--prefer-online", "--fetch-retries=1", "--fetch-timeout=12000"],
		{ maxBuffer: 4 * 1024 * 1024 },
	);
	return stdout;
}

async function main(args) {
	if (args.some((a) => a !== "--diff")) throw Error("用法：npm run upstream [-- --diff]");
	const entries = Object.entries(baselines());
	const results = await Promise.allSettled(
		entries.map(([name, base]) => checkUpstream(name, base, npm, args.includes("--diff"))),
	);
	for (const [i, result] of results.entries()) {
		if (result.status === "rejected") {
			const e = result.reason;
			console.error(entries[i][0] + "  检查失败  " + (e.stderr?.trim() || e.code || e.message));
			process.exitCode = 1;
			continue;
		}
		const { name, base, latest, status, files } = result.value;
		console.log(name.padEnd(18), base.padEnd(10), "→", latest.padEnd(10), status);
		if (files !== undefined) console.log(files || "没有文件变化");
	}
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	main(process.argv.slice(2)).catch((e) => {
		console.error(e.message);
		process.exitCode = 1;
	});
}
