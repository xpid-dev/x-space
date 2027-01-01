import { describe, expect, it } from "vitest";
import tileSource from "./Tile.svelte?raw";

// Regression guard for QA-2: every tile must show its price/rent or
// special-space readout at all viewports. The mobile media query used to
// `display: none` the .readout, leaving 0 of 28 tiles labelled on phones.
// CSS cannot be exercised by Vitest, so assert the invariant on the source.
describe("Tile readout visibility", () => {
	it("never hides .readout (no display: none on the readout rule)", () => {
		expect(tileSource).not.toMatch(/\.readout\s*\{[^}]*display:\s*none/);
	});

	it("keeps a visible .readout rule and renders the readout element", () => {
		expect(tileSource).toMatch(/\.readout\s*\{/);
		expect(tileSource).toContain('<div class="readout">{readout}</div>');
	});
});
