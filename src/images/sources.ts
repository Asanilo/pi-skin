import { state } from "../../render/src/core/state.ts";
import { lex } from "../../render/src/core/render/lexer.ts";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { resolve, extname } from "node:path";
import { type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Image, getImageDimensions } from "@earendil-works/pi-tui";

export type Picture = { data: string; mimeType: string };
export function localImage(path: string): Picture | undefined {
	try {
		path = path.replace(/^~\//, homedir() + "/");
		const mimeType = (
			{
				".png": "image/png",
				".jpg": "image/jpeg",
				".jpeg": "image/jpeg",
				".gif": "image/gif",
				".webp": "image/webp",
			} as Record<string, string>
		)[extname(path).toLowerCase()];
		const stat = lstatSync(path);
		if (!mimeType || !stat.isFile() || stat.size > 20 * 1024 * 1024) return;
		const data = readFileSync(path).toString("base64");
		if (getImageDimensions(data, mimeType)) return { data, mimeType };
	} catch {
		/* Clipboard files may already have expired. */
	}
}

const prefix = tmpdir() + "/pi-clipboard-";
const clipPattern = new RegExp(
	prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[a-f0-9-]{36}\\.(?:png|jpe?g|webp|gif)",
	"gi",
);
export function clipboardPaths(text: string): string[] {
	return text.match(clipPattern) ?? [];
}

// Pi inserts dropped paths as text. Only open these from the live editor,
// never expand arbitrary filenames in imported or resumed chat histories.
export function editorPaths(text: string, cwd: string, plainPaths = false) {
	const paths: string[] = [];
	for (const line of text.split("\n")) {
		const clips = clipboardPaths(line);
		if (clips.length) {
			paths.push(...clips);
			continue;
		}
		// Pi 1.11 drops the completion trigger. A leading @ can now belong to the filename.
		const pattern = plainPaths
			? /(?:^|\s)("[^"]+"|'[^']+'|[^\s"']+)(?=\s|$)/g
			: /(?:^|\s)@?("[^"]+"|'[^']+'|(?:\/|@|\.\.?\/|~\/)[^\s]+)(?=\s|$)/g;
		for (const match of line.matchAll(pattern)) {
			const name = match[1].replace(plainPaths ? /^["']|["']$/g : /^["'@]|["']$/g, "");
			if (/\.(?:png|jpe?g|gif|webp)$/i.test(name) && !/^(?:[a-z]+:|\/\/)/i.test(name))
				paths.push(resolve(cwd, name.replace(/^~\//, homedir() + "/")));
		}
	}
	return paths;
}

export function thumbnail(pic: Picture, maxWidthCells = 22, maxHeightCells = 6) {
	return new Image(pic.data, pic.mimeType, { fallbackColor: (s) => s }, { maxWidthCells, maxHeightCells });
}

export function pictures(content: any) {
	const parts =
		typeof content === "string" ? [{ type: "text", text: content }] : Array.isArray(content) ? content : [];
	const saved: Picture[] = parts.filter((p: any) => p.type === "image" && p.data && p.mimeType);
	const paths: string[] = saved.length
		? []
		: parts.flatMap((p: any) => (p.type === "text" ? clipboardPaths(p.text) : []));
	return { saved, paths };
}

export type Source = Picture | string;
export function markdownImages(text: string, cwd: string): string[] {
	if (!text.includes("![")) return [];
	const out: string[] = [];
	function visit(tokens: any[]) {
		for (const t of tokens) {
			if (t.type === "image" && typeof t.href === "string") {
				try {
					const name = decodeURIComponent(t.href);
					if (!/\.(png|jpe?g|gif|webp)$/i.test(name) || /^(?:[a-z]+:|\/\/)/i.test(name)) continue;
					const file = realpathSync(resolve(cwd, name.replace(/^~\//, homedir() + "/")));
					if (
						[cwd, resolve(homedir(), "Downloads"), resolve(homedir(), "Pictures")].some((root) =>
							file.startsWith(resolve(root) + "/"),
						) ||
						clipboardPaths(file).includes(file)
					)
						out.push(file);
				} catch {
					/* missing files keep the normal Markdown fallback */
				}
			}
			if (t.tokens) visit(t.tokens);
			if (t.items) visit(t.items);
		}
	}
	visit(lex(text, false));
	return out;
}

export function messageSources(message: any, cwd: string): Source[] {
	if (message.role === "assistant") {
		if (!state.enabled || !state.markdownImages) return [];
		return message.content.flatMap((p: any) => (p.type === "text" ? markdownImages(p.text, cwd) : []));
	}
	if (message.role !== "user") return [];
	const { saved, paths } = pictures(message.content);
	return [...saved, ...paths];
}

// Match only read calls for the same clipboard file, never an adjacent arbitrary image.
export function readBackups(ctx: ExtensionContext) {
	const calls = new Map<string, string>(),
		saved = new Map<string, Picture>();
	for (const e of ctx.sessionManager.getBranch()) {
		if (e.type !== "message") continue;
		const m = e.message;
		if (m.role === "assistant")
			for (const part of m.content) {
				if (part.type !== "toolCall" || part.name !== "read") continue;
				const path = part.arguments.path;
				if (typeof path === "string" && clipboardPaths(path).includes(path)) calls.set(part.id, path);
			}
		if (m.role === "toolResult" && m.toolName === "read" && !m.isError) {
			const path = calls.get(m.toolCallId),
				pic = m.content.find((p) => p.type === "image");
			if (path && pic) saved.set(path, pic);
		}
	}
	return saved;
}
