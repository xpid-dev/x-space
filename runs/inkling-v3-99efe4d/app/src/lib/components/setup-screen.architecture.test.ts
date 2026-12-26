import { describe, expect, test } from "vitest";
import { readAppCss } from "./board/read-app-css";

/**
 * Regression guard for the setup-screen touch-target floor (QA-1):
 * every interactive target on the setup screen — name inputs, color
 * swatches, icon swatches, Fast-Pace modifier switches, and the help
 * link — must expose a ≥44px box (hit area) per DESIGN-BRIEF.md §2.
 * The visual glyphs may stay small; the boxes must not.
 */
// Strip comments so they can't pollute selector extraction.
const css = readAppCss().replace(/\/\*[\s\S]*?\*\//g, "");

function rulesOf(block: string, selector: string): string[] {
	const out: string[] = [];
	for (const m of block.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
		const selectors = m[1]
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		if (selectors.length === 1 && selectors[0] === `.${selector}`) out.push(m[2]);
	}
	return out;
}

function pseudoRuleOf(block: string, selector: string, pseudo: string): string[] {
	const out: string[] = [];
	for (const m of block.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
		const selectors = m[1]
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		if (selectors.length === 1 && selectors[0] === `.${selector}::${pseudo}`) out.push(m[2]);
	}
	return out;
}

function sizeOf(body: string, property: string): number | null {
	const match = body.match(new RegExp(`${property}:\\s*([0-9.]+)rem`));
	return match ? Number.parseFloat(match[1]) : null;
}

describe("setup-screen touch-target floor (≥44px)", () => {
	test("name input declares a ≥2.85rem min-height", () => {
		const bodies = rulesOf(css, "player-name-input");
		expect(bodies.length).toBeGreaterThan(0);
		const [body] = bodies;
		const minHeight = sizeOf(body, "min-height");
		expect(minHeight, `.player-name-input missing min-height: ${body}`).not.toBeNull();
		expect(minHeight as number).toBeGreaterThanOrEqual(2.85);
	});

	test("color swatch hit area is ≥2.85rem (visual circle stays 1.35rem)", () => {
		const [buttonRule] = rulesOf(css, "swatch");
		const [beforeRule] = pseudoRuleOf(css, "swatch", "before");
		expect(buttonRule, ".swatch rule must exist").toBeDefined();
		expect(sizeOf(buttonRule, "width")).toBeGreaterThanOrEqual(2.85);
		expect(sizeOf(buttonRule, "height")).toBeGreaterThanOrEqual(2.85);
		// The visible circle stays compact — the hit area is what grew.
		expect(beforeRule, ".swatch::before rule must exist").toBeDefined();
		expect(sizeOf(beforeRule, "width") as number).toBeLessThanOrEqual(1.35);
		expect(sizeOf(beforeRule, "height") as number).toBeLessThanOrEqual(1.35);
	});

	test("icon swatch hit area is ≥2.85rem", () => {
		const [body] = rulesOf(css, "icon-swatch");
		expect(body, ".icon-swatch rule must exist").toBeDefined();
		const height = sizeOf(body, "height");
		const minHeight = sizeOf(body, "min-height");
		expect(Math.max(height ?? 0, minHeight ?? 0)).toBeGreaterThanOrEqual(2.85);
	});

	test("modifier switch hit area is ≥2.85rem in both axes", () => {
		const [body] = rulesOf(css, "modifier-switch");
		expect(body, ".modifier-switch rule must exist").toBeDefined();
		const width = sizeOf(body, "width");
		const height = sizeOf(body, "height");
		const minHeight = sizeOf(body, "min-height");
		expect(width).toBeGreaterThanOrEqual(2.85);
		expect(Math.max(height ?? 0, minHeight ?? 0)).toBeGreaterThanOrEqual(2.85);
	});

	test("switch pill track stays compact (painted via ::before, not the root box)", () => {
		const [beforeRule] = pseudoRuleOf(css, "modifier-switch", "before");
		expect(beforeRule, ".modifier-switch::before rule must exist").toBeDefined();
		const trackHeight = sizeOf(beforeRule, "height");
		expect(trackHeight).not.toBeNull();
		expect(trackHeight as number).toBeLessThanOrEqual(2);
	});

	test("help link declares a ≥2.85rem min-height", () => {
		const [body] = rulesOf(css, "help-link");
		expect(body, ".help-link rule must exist").toBeDefined();
		const minHeight = sizeOf(body, "min-height");
		expect(minHeight, `.help-link missing min-height: ${body}`).not.toBeNull();
		expect(minHeight as number).toBeGreaterThanOrEqual(2.85);
	});

	test("no interactive setup rule ships a sub-floor fixed height (27px-era revert)", () => {
		for (const selector of ["player-name-input", "icon-swatch", "modifier-switch", "help-link"]) {
			for (const body of rulesOf(css, selector)) {
				const height = sizeOf(body, "height");
				if (height !== null) {
					expect(height, `.${selector} height ${height}rem below the floor`).toBeGreaterThanOrEqual(
						2.85,
					);
				}
			}
		}
	});

	test("graphics toggle declares a ≥2.85rem min-height (hit-area floor)", () => {
		const bodies = rulesOf(css, "graphics-toggle");
		expect(bodies.length).toBeGreaterThan(0);
		const [body] = bodies;
		const minHeight = sizeOf(body, "min-height");
		expect(minHeight, `.graphics-toggle missing min-height: ${body}`).not.toBeNull();
		expect(minHeight as number).toBeGreaterThanOrEqual(2.85);
	});

	test("graphics toggle keeps a ≥2.85rem min-width even when icon-only", () => {
		const [body] = rulesOf(css, "graphics-toggle");
		const minWidth = sizeOf(body, "min-width");
		expect(minWidth, `.graphics-toggle missing min-width: ${body}`).not.toBeNull();
		expect(minWidth as number).toBeGreaterThanOrEqual(2.85);
	});
});
