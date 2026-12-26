import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { readAppCss } from "./read-app-css";

/**
 * Regression guard for the mobile tile-fit defect (QA-1): at 390px the
 * perimeter tiles are ~46px wide, so long words ("Andromeda", "Whirlpool",
 * "Sombrero", "Wormhole", "Triangulum", "Transmission") must be fitted to
 * the tile — never broken mid-word, never clipped, and never carrying a
 * phantom padding reserve on tiles that have no tokens.
 *
 * These checks fail loudly if a future edit re-introduces break-word/hyphens
 * on mobile names, drops the fitted tiers, or adds blanket bottom padding to
 * the tag/hint on non-token tiles.
 */
const css = readAppCss();
const tileSvelte = readFileSync(new URL("./space-tile.svelte", import.meta.url), "utf8");

const mobileBlocks = [...css.matchAll(/@media \(max-width: 560px\)\s*\{([\s\S]*?)\n\}/g)].map(
	(m) => m[1],
);

function rulesOf(block: string, selector: string): string[] {
	// Match rules whose comma-separated selector list contains exactly this
	// single-class selector (e.g. .tile-name { ... }) — never scoped rules
	// like .tile--tokens .tile-tag { ... }. Comments are stripped first.
	const cleaned = block.replace(/\/\*[\s\S]*?\*\//g, "");
	const out: string[] = [];
	for (const m of cleaned.matchAll(/(?:^|\n)\s*([^{]+)\{([^}]*)\}/g)) {
		const terms = m[1].split(",").map((t) => t.trim());
		if (terms.includes(`.${selector}`)) out.push(m[2]);
	}
	return out;
}

function scopedRulesOf(block: string, prefix: string, selector: string): string[] {
	const out: string[] = [];
	const re = new RegExp(`\\.${prefix}\\s+\\.${selector}(?=[\\s,{])[^{]*\\{([^}]*)\\}`, "g");
	for (const m of block.matchAll(re)) out.push(m[1]);
	return out;
}

describe("mobile tile fit (≤560px)", () => {
	test("mobile media blocks exist", () => {
		expect(mobileBlocks.length).toBeGreaterThan(0);
	});

	test("mobile names never break mid-word", () => {
		const bodies = mobileBlocks.flatMap((block) => rulesOf(block, "tile-name"));
		expect(bodies.length, "mobile block must define .tile-name").toBeGreaterThan(0);
		for (const body of bodies) {
			expect(body).not.toMatch(/hyphens:\s*auto/i);
			expect(body).not.toMatch(/overflow-wrap:\s*(?:break-word|anywhere)/i);
			expect(body).not.toMatch(/word-break:\s*(?:break-all|anywhere)/i);
		}
	});

	test("mobile fitted name sizes exist and stay readable", () => {
		for (const tier of ["fit-sm", "fit-xs", "fit-xxs"]) {
			const bodies = mobileBlocks.flatMap((block) => rulesOf(block, `tile-name--${tier}`));
			expect(bodies.length, `mobile block must define .tile-name--${tier}`).toBeGreaterThan(0);
			for (const body of bodies) {
				const match = body.match(/font-size:\s*([0-9.]+)rem/);
				expect(match, `.tile-name--${tier} missing font-size: ${body}`).not.toBeNull();
				const px = Number.parseFloat(match?.[1] ?? "0") * 16;
				// Fitted sizes shrink long words below the standard 8px tier but must
				// stay at or above the micro-label floor.
				expect(px, `.tile-name--${tier} too small`).toBeGreaterThanOrEqual(5);
			}
		}
	});

	test("plain tag/hint rules carry no phantom bottom reserve", () => {
		for (const selector of ["tile-tag", "tile-hint"]) {
			for (const block of mobileBlocks) {
				for (const body of rulesOf(block, selector)) {
					const reserve = body.match(/padding-bottom:\s*([0-9.]+)rem/);
					if (reserve) {
						expect(
							Number.parseFloat(reserve[1]),
							`.${selector} must not carry a phantom reserve on non-token tiles`,
						).toBeLessThanOrEqual(0.5);
					}
				}
			}
		}
	});

	test("the token reserve is scoped to token-bearing tiles", () => {
		for (const selector of ["tile-hint", "tile-tag"]) {
			for (const prefix of ["tile--tokens", "tile--tokens-full"]) {
				const bodies = mobileBlocks.flatMap((block) => scopedRulesOf(block, prefix, selector));
				expect(bodies.length, `mobile block must define .${prefix} .${selector}`).toBeGreaterThan(
					0,
				);
				for (const body of bodies) {
					const reserve = body.match(/padding-bottom:\s*([0-9.]+)rem/);
					expect(reserve, `.${prefix} .${selector} missing padding-bottom: ${body}`).not.toBeNull();
					const px = Number.parseFloat(reserve?.[1] ?? "0") * 16;
					expect(px, `.${prefix} .${selector} reserve too small`).toBeGreaterThanOrEqual(0.7 * 16);
				}
			}
		}
	});

	test("the earth corner hint stays in flow (not absolutely positioned)", () => {
		for (const block of mobileBlocks) {
			for (const body of rulesOf(block, "tile-hint--earth")) {
				expect(body).not.toMatch(/position:\s*absolute/i);
			}
		}
	});

	test("the component fits names per-space and marks token tiles", () => {
		expect(tileSvelte).toMatch(/longest/);
		expect(tileSvelte).toMatch(/split\((?:" "|\/\\s\+\/)\)/);
		expect(tileSvelte).toMatch(/tile--tokens/);
		expect(tileSvelte).toMatch(/NAME_FIT_TIERS/);
	});
});
