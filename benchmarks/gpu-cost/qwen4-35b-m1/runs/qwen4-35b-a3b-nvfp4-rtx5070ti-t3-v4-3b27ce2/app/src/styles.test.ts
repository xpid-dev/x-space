import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * CSS function validity gate — regression for REV-1 (M1 remediation).
 *
 * Biome and ESLint never inspect CSS inside Svelte `<style>` blocks, and an
 * invalid function component invalidates the whole declaration at parse
 * time, so browsers silently drop it. `ra(rgba(...))` shipped to production
 * that way and killed the Board void-atmosphere gradients at every viewport.
 * These tests scan every declaration value in `src/` and fail on unknown
 * function calls so this bug class can never ship again.
 */

const PROJECT_ROOT = fileURLToPath(new URL("../", import.meta.url));
const SRC_ROOT = join(PROJECT_ROOT, "src");

/** Standard CSS value functions plus Svelte's `:global()` selector function. */
const KNOWN_FUNCTIONS = new Set([
	// Substitution & conditional values
	"var",
	"env",
	"attr",
	"counter",
	"counters",
	"toggle",
	"anchor-size",
	"anchor-position",
	"style",
	"if",
	"switch",
	"selector",
	"nest",
	// Colors
	"rgb",
	"rgba",
	"hsl",
	"hsla",
	"hwb",
	"lab",
	"lch",
	"oklab",
	"oklch",
	"color",
	"color-mix",
	"device-cmyk",
	"light-dark",
	"contrast",
	// Gradients & images
	"linear-gradient",
	"radial-gradient",
	"conic-gradient",
	"repeating-linear-gradient",
	"repeating-radial-gradient",
	"repeating-conic-gradient",
	"-webkit-gradient",
	"-webkit-linear-gradient",
	"-webkit-radial-gradient",
	"-moz-linear-gradient",
	"-moz-radial-gradient",
	"cross-fade",
	"image",
	"image-set",
	"-webkit-image-set",
	"url",
	"src",
	"local",
	"format",
	"paint",
	"element",
	// Layout repetition
	"repeat",
	// Math
	"calc",
	"min",
	"max",
	"clamp",
	"round",
	"abs",
	"sign",
	"pow",
	"sqrt",
	"hypot",
	"mod",
	"rem",
	"log",
	"exp",
	"atan",
	"atan2",
	"sin",
	"cos",
	"tan",
	"asin",
	"acos",
	"step",
	// Shapes & paths
	"path",
	"circle",
	"ellipse",
	"inset",
	"polygon",
	"rect",
	"xywh",
	// Easing & timing
	"linear",
	"cubic-bezier",
	"steps",
	// Transforms
	"translate",
	"translateX",
	"translateY",
	"translateZ",
	"translate3d",
	"rotate",
	"rotateX",
	"rotateY",
	"rotateZ",
	"rotate3d",
	"scale",
	"scaleX",
	"scaleY",
	"scaleZ",
	"scale3d",
	"skew",
	"skewX",
	"skewY",
	"matrix",
	"matrix3d",
	"perspective",
	// Filters
	"blur",
	"brightness",
	"grayscale",
	"saturate",
	"sepia",
	"hue-rotate",
	"invert",
	"opacity",
	"drop-shadow",
	// Svelte scoped-selector function (selectors only; kept for safety)
	"global",
]);

/** A CSS declaration: `prop: value` terminated by `;` or the closing `}` of the block. */
const DECLARATION = /([a-zA-Z_-][\w-]*)\s*:\s*([^;{}]+)[;}]/g;
const FUNCTION_CALL = /([a-zA-Z_-][\w-]*)\s*\(/g;
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;

function walk(dir: string): string[] {
	const found: string[] = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) {
			found.push(...walk(full));
		} else if (/\.(svelte|css)$/.test(entry.name)) {
			found.push(full);
		}
	}
	return found;
}

/** Comment-free CSS bodies: whole file for `.css`, each `<style>` block for `.svelte`. */
function styleBodies(file: string): string[] {
	const text = readFileSync(file, "utf8");
	const bodies = file.endsWith(".css")
		? [text]
		: [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1] ?? "");
	return bodies.map((body) => body.replace(BLOCK_COMMENT, ""));
}

describe("CSS function validity gate (REV-1)", () => {
	it("uses only known CSS functions in every declaration value across src/", () => {
		const offenders: string[] = [];
		let declarations = 0;
		for (const file of walk(SRC_ROOT)) {
			const shown = relative(PROJECT_ROOT, file);
			for (const body of styleBodies(file)) {
				for (const decl of body.matchAll(DECLARATION)) {
					const value = decl[2];
					if (value === undefined) {
						continue;
					}
					declarations += 1;
					for (const fn of value.matchAll(FUNCTION_CALL)) {
						const name = fn[1];
						if (name !== undefined && !KNOWN_FUNCTIONS.has(name)) {
							offenders.push(`${shown}: ${name}(...)`);
						}
					}
				}
			}
		}
		// The gate must actually scan something — an empty scan would pass silently.
		expect(declarations).toBeGreaterThan(100);
		expect(offenders).toEqual([]);
	});

	it("keeps the Board void atmosphere as three parseable gradient layers (REV-1)", () => {
		const board = readFileSync(join(SRC_ROOT, "lib/components/board/Board.svelte"), "utf8").replace(
			BLOCK_COMMENT,
			"",
		);
		const background = board.match(/\.void-atmosphere\s*\{[^}]*?background:\s*([^;]+);/)?.[1] ?? "";
		expect(background).not.toBe("");
		// Center glow + two orbital rings (ion cyan, violet) must all survive parsing…
		expect(background.match(/radial-gradient\(/g) ?? []).toHaveLength(3);
		expect(background).toContain("rgba(75, 225, 255");
		expect(background).toContain("rgba(139, 92, 246");
		// …and every color stop must be a real function, not a broken wrapper like `ra(`.
		const unknown = [...background.matchAll(FUNCTION_CALL)]
			.map((fn) => fn[1] ?? "")
			.filter((name) => !KNOWN_FUNCTIONS.has(name));
		expect(unknown).toEqual([]);
	});
});
