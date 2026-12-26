// Build only into the installer's empty staging directory. The checkout stays usable by Pi directly.
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const dest = resolve(process.argv[2]);
if (readdirSync(dest).length) throw Error("Release directory must be empty");
for (const path of [
	"package-lock.json",
	".npmrc",
	"LICENSE",
	"THIRD_PARTY.md",
	"themes",
	"tidy/LICENSE",
	"render/LICENSE",
	"open-tui/LICENSE",
	"open-tui/package-lock.json",
]) {
	cpSync(path, join(dest, path), { recursive: true });
}

for (const dir of [".", "open-tui", "tidy"]) {
	const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
	const [entry] = pkg.pi.extensions;
	if (pkg.pi.extensions.length !== 1) throw Error("Expected one entry for " + pkg.name);
	const out = join(dest, dir);
	mkdirSync(out, { recursive: true });

	// Pi exposes its own modules through Jiti. Import them once there, preserving
	// host class identity. All other dependencies resolve beside the native body.
	const result = await build({
		entryPoints: [join(dir, entry)],
		bundle: true,
		platform: "node",
		target: "node26",
		format: "cjs",
		packages: "external",
		charset: "utf8",
		write: false,
		metafile: true,
		define: { "import.meta.url": "entryUrl" },
		banner: {
			js: `module.exports = function load(host, entryUrl) {
	const inner = { exports: {} };
	(function (module, exports, require) {`,
		},
		footer: {
			js: `	})(inner, inner.exports, id => Object.hasOwn(host, id) ? host[id] : require(id));
	return inner.exports.default;
};`,
		},
	});
	const hosts = new Set();
	for (const dep of Object.values(result.metafile.outputs)[0].imports) {
		if (!dep.path.startsWith("@earendil-works/")) continue;
		if (dep.kind !== "require-call") throw Error("Unsupported host import: " + dep.path);
		hosts.add(dep.path);
	}

	// A changed body must get a new Node cache key even during an in-process /reload.
	const body = result.outputFiles[0].contents;
	const hash = createHash("sha256").update(body).digest("hex").slice(0, 20);
	const filename = `runtime-${hash}.cjs`;
	const modules = [...hosts].sort();
	const loader = [
		'import { createRequire } from "node:module";',
		...modules.map((name, i) => `import * as host${i} from ${JSON.stringify(name)};`),
		`const load = createRequire(import.meta.url)("./${filename}");`,
		"export default load({",
		...modules.map((name, i) => `  ${JSON.stringify(name)}: host${i},`),
		"}, import.meta.url);",
		"",
	].join("\n");
	pkg.pi.extensions = ["./index.js"];
	writeFileSync(join(out, filename), body);
	writeFileSync(join(out, "index.js"), loader);
	writeFileSync(join(out, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
}
