// Exercise Pi's actual extension loader before switching the live directory.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const release = resolve(process.argv[2]);
const home = resolve(process.argv[3]);
const agent = join(home, ".pi/agent");
mkdirSync(agent, { recursive: true });
const packages = ["open-tui", "tidy", "."].map((sub) => join(release, sub));
const check = spawnSync(
	"pi",
	[
		"--mode",
		"rpc",
		"--offline",
		"--no-session",
		"--no-mcp",
		"-na",
		"-nc",
		"-ns",
		...packages.flatMap((path) => ["-e", path]),
	],
	{
		input: JSON.stringify({ type: "get_commands" }) + "\n",
		encoding: "utf8",
		timeout: 30000,
		cwd: home,
		env: {
			HOME: home,
			PATH: process.env.PATH,
			TMPDIR: home,
			LANG: "C.UTF-8",
			PI_CODING_AGENT_DIR: agent,
			PI_OFFLINE: "1",
			PI_SKIP_VERSION_CHECK: "1",
		},
	},
);
if (check.error) throw check.error;
const reply = check.stdout
	.split("\n")
	.filter((line) => line.startsWith("{"))
	.map((line) => JSON.parse(line))
	.find((message) => message.type === "response" && message.command === "get_commands" && message.success);
const commands = reply?.data?.commands;
const required = ["open-tui", "tidy", "better-render", "skin-settings", "skin-resume", "images", "bookmarks"];
if (
	check.status !== 0 ||
	!Array.isArray(commands) ||
	!required.every((name) => commands.some((c) => c.name === name && c.source === "extension"))
) {
	console.error(check.stderr);
	throw Error("Pi failed to register the staged extensions");
}
console.log("Pi loaded all three staged extensions.");
