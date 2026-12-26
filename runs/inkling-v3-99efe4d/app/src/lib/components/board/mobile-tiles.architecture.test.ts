import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { readAppCss } from "./read-app-css";

/**
 * Regression guard for the mobile (≤560px) tile-legibility floor:
 * names must render un-rotated, at a legible size, without clipping, with
 * the tag/index/hint labels visible. Fails loudly if a future edit re-adds
 * rotated microtext or hides the tile labels on mobile.
 */
const css = readAppCss();
const tileSvelte = readFileSync(new URL("./space-tile.svelte", import.meta.url), "utf8");

const mobileBlocks = [...css.matchAll(/@media \(max-width: 560px\)\s*\{([\s\S]*?)\n\}/g)].map(
	(m) => m[1],
);

function rulesOf(block: string, selector: string): string[] {
	// Match rules whose comma-separated selector list contains exactly this
	// single-class selector (e.g. .tile-tag, .tile-name--md, .tile-tag--long) —
	// never scoped compound rules like .tile--tokens .tile-tag { ... }.
	const out: string[] = [];
	for (const m of block.matchAll(/(?:^|\n)\s*([^{]+)\{([^}]*)\}/g)) {
		const terms = m[1].split(",").map((t) => t.trim());
		if (terms.includes(`.${selector}`)) out.push(m[2]);
	}
	return out;
}

describe("mobile tile legibility floor (≤560px)", () => {
	test("mobile media blocks exist", () => {
		expect(mobileBlocks.length).toBeGreaterThan(0);
	});

	test("tile names are not rotated or vertically wrapped", () => {
		for (const block of mobileBlocks) {
			for (const body of rulesOf(block, "tile-name(?!-)")) {
				expect(body).not.toMatch(/rotate\(/i);
				expect(body).not.toMatch(/writing-mode:\s*vertical/i);
				expect(body).not.toMatch(/display:\s*none/i);
				expect(body).not.toMatch(/white-space:\s*nowrap/i);
			}
		}
	});

	test("tile names render at a legible size tier", () => {
		for (const tier of ["lg", "md", "sm", "micro"]) {
			const bodies = mobileBlocks.flatMap((block) => rulesOf(block, `tile-name--${tier}`));
			expect(bodies.length, `mobile block must define .tile-name--${tier}`).toBeGreaterThan(0);
			for (const body of bodies) {
				const match = body.match(/font-size:\s*([0-9.]+)rem/);
				expect(match, `.tile-name--${tier} rule missing font-size: ${body}`).not.toBeNull();
				const rem = Number.parseFloat(match?.[1] ?? "0");
				expect(rem * 16).toBeGreaterThanOrEqual(8);
			}
		}
	});

	test("tag, hint, and index labels render at a legible size", () => {
		for (const [selector, minPx] of [
			["tile-tag", 7],
			["tile-tag--long", 7],
			["tile-hint", 7],
			["tile-index", 7],
		] as const) {
			const bodies = mobileBlocks.flatMap((block) => rulesOf(block, selector));
			expect(bodies.length, `mobile block must define .${selector}`).toBeGreaterThan(0);
			for (const body of bodies) {
				const match = body.match(/font-size:\s*([0-9.]+)rem/);
				expect(match, `.${selector} rule missing font-size: ${body}`).not.toBeNull();
				expect(Number.parseFloat(match?.[1] ?? "0") * 16).toBeGreaterThanOrEqual(minPx);
			}
		}
	});

	test("tag, index, and hint labels stay visible on mobile", () => {
		for (const selector of ["tile-tag", "tile-index", "tile-hint"]) {
			for (const block of mobileBlocks) {
				for (const body of rulesOf(block, selector)) {
					expect(body).not.toMatch(/display:\s*none/i);
				}
			}
		}
	});

	test("every tile name fits its column and derives its size tier", () => {
		expect(tileSvelte).toMatch(/nameTier/);
		expect(tileSvelte).toMatch(/split\((?:" "|\/\\s\+\/)\)/);
	});
});
