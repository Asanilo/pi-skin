/**
 * pi's MathBackend: MathJax from the vendored CommonJS bundle (published
 * package) or node_modules (development checkout), rasterized by resvg-js with
 * the fonts cjk-font.ts picks for \text{…}. Installed on import.
 * PI_BETTER_RENDER_TEX_PACKAGES chooses the TeX packages (see resolveTexPackages).
 */
import { createRequire } from "node:module";
import { setMathBackend } from "../core/math/mathjax.ts";
import { textFontOptions } from "./cjk-font.ts";

const require = createRequire(import.meta.url);
let Resvg: any;

setMathBackend({
	loadLibrary() {
		const library = require("pi-better-render/vendor/mathjax.cjs");
		Resvg ??= require("@resvg/resvg-js").Resvg;
		return library;
	},
	rasterizeSvg(svg) {
		Resvg ??= require("@resvg/resvg-js").Resvg;
		return new Resvg(svg, {
			font: svg.includes("<text") ? textFontOptions(svg) : { loadSystemFonts: false },
			shapeRendering: 2,
			textRendering: 2,
			logLevel: "error",
		})
			.render()
			.asPng();
	},
	texPackages: () => process.env.PI_BETTER_RENDER_TEX_PACKAGES,
});
