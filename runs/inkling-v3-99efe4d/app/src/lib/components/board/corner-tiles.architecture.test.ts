import { describe, expect, test } from "vitest";
import { readAppCss } from "./read-app-css";

/**
 * Regression guard (QA-2): mobile corner tiles must be legible — the glyph
 * sits in flow above the name (never absolutely positioned over it), the
 * hint reserves room for the absolute token cluster, and nothing rides the
 * tile border. Prevents regressions of the absolute-glyph/absolute-tokens
 * stack-up found in the M2 QA report.
 */
const css = readAppCss();

const mobileBlocks = [...css.matchAll(/@media \(max-width: 560px\)\s*\{([\s\S]*?)\n\}/g)].map(
	(m) => m[1],
);

function rulesOf(block: string, selector: string): string[] {
	const out: string[] = [];
	for (const m of block.matchAll(new RegExp(`\\.${selector}(?=[\\s,{])[^{]*\\{([^}]*)\\}`, "g"))) {
		out.push(m[1]);
	}
	return out;
}

function firstRem(body: string, property: string): number | null {
	const match = body.match(new RegExp(`${property}:\\s*([0-9.]+)rem`));
	return match ? Number.parseFloat(match[1]) : null;
}

describe("mobile corner-tile layout (≤560px)", () => {
	test("mobile media blocks exist", () => {
		expect(mobileBlocks.length).toBeGreaterThan(0);
	});

	test("the plain stylesheet never uses :global() (invalid in plain CSS, rule silently dropped)", () => {
		expect(css).not.toMatch(/:global\(/);
	});

	test("the corner glyph sits in flow (not absolutely positioned over the name)", () => {
		const bodies = mobileBlocks.flatMap((block) => rulesOf(block, "corner-glyph"));
		expect(bodies.length).toBeGreaterThan(0);
		for (const body of bodies) {
			expect(body).not.toMatch(/position:\s*absolute/i);
		}
	});

	test("the hint/tag reserve room for the absolute token cluster (scoped to tiles with tokens)", () => {
		// The absolute token grid lives in the bottom of a tile, so the hint/tag
		// must reserve room — but only on tiles that actually have tokens (the
		// .tile--tokens / .tile--tokens-full classes). Plain rules must not waste
		// the tile's height on tokens that are never present.
		const scoped = (selector: string) =>
			mobileBlocks.flatMap((block) =>
				[
					...block.matchAll(
						new RegExp(`\\.tile--tokens\\.?[^{]*\\.${selector}[^{]*\\{([^}]*)\\}`, "g"),
					),
				].map((m) => m[1]),
			);
		for (const selector of ["tile-hint", "tile-tag"]) {
			const bodies = scoped(selector);
			expect(bodies.length, `mobile block must define .tile--tokens .${selector}`).toBeGreaterThan(
				0,
			);
			const reserve = Math.max(...bodies.map((body) => firstRem(body, "padding-bottom") ?? 0));
			// One-row cluster: 1 × 0.44rem token + 0.04rem gap + 0.16rem bottom offset.
			expect(
				reserve,
				`.tile--tokens .${selector} reserve too small: ${bodies}`,
			).toBeGreaterThanOrEqual(0.7);
			const fullBodies = mobileBlocks.flatMap((block) =>
				[
					...block.matchAll(
						new RegExp(`\\.tile--tokens-full[^{]*\\.${selector}[^{]*\\{([^}]*)\\}`, "g"),
					),
				].map((m) => m[1]),
			);
			expect(
				fullBodies.length,
				`mobile block must define the two-row token-cluster reserve: ${selector}`,
			).toBeGreaterThan(0);
			const fullReserve = Math.max(
				...fullBodies.map((body) => firstRem(body, "padding-bottom") ?? 0),
			);
			// Two-row cluster: 2 × 0.44rem tokens + 0.04rem gap + 0.16rem bottom offset.
			expect(
				fullReserve,
				`.tile--tokens-full .${selector} reserve too small`,
			).toBeGreaterThanOrEqual(1.1);
		}
	});

	test("the absolute token grid never rides the tile border", () => {
		const bodies = mobileBlocks.flatMap((block) => rulesOf(block, "token-grid"));
		expect(bodies.length).toBeGreaterThan(0);
		for (const body of bodies) {
			const bottom = firstRem(body, "bottom");
			expect(bottom, `.token-grid rule missing bottom: ${body}`).not.toBeNull();
			expect(bottom ?? 0).toBeGreaterThanOrEqual(0.1);
		}
	});

	test("the tile name is a plain centered block (not an anonymous flex item that overflows)", () => {
		const bodies = mobileBlocks.flatMap((block) => rulesOf(block, "tile-name(?!-)"));
		expect(bodies.length).toBeGreaterThan(0);
		for (const body of bodies) {
			expect(body).not.toMatch(/display:\s*flex/i);
		}
	});
});
