// Load before importing Pi. User language, theme, and sessions must not affect fixtures.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "pi-skin-test-"));
process.env.PI_CODING_AGENT_DIR = dir;
process.env.PI_CODING_AGENT_SESSION_DIR = join(dir, "sessions");
process.env.PI_OFFLINE = "1";
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
