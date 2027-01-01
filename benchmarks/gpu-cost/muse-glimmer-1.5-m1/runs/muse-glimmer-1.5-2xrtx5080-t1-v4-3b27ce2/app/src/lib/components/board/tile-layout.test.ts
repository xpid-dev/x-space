/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";
import tileSource from "./Tile.svelte?raw";

/**
 * CSS-invariant regression guard for QA-1/QA-2 (tile labels clipped).
 * Root cause: flex text blocks with `overflow:hidden` have an automatic
 * flex minimum of 0, so they shrank below their content height while the
 * dock took the tile. These invariants keep labels at full height; the
 * rendered clientHeight/scrollHeight check is exercised by the runtime
 * probe + screenshots in `npm run verify`.
 */
const css = tileSource;

describe("Tile layout invariants", () => {
	it("text blocks never shrink below content height", () => {
		expect(css).toMatch(/\.ribbon,\s*\.name,\s*\.readout,\s*\.rent\s*\{\s*flex:\s*0 0 auto/);
	});

	it("dock absorbs leftover height and may shrink to zero", () => {
		expect(css).toMatch(/\.dock\s*\{[\s\S]*?flex:\s*1 1 auto;\s*min-height:\s*0;/);
	});

	it("mobile corner names use the small name size, not the desktop corner size", () => {
		const mobile = css.slice(css.indexOf("@media (max-width: 640px)"));
		expect(mobile).toMatch(/\.tile\.corner \.name\s*\{\s*font-size:\s*7\.5px/);
		expect(mobile).toMatch(/\.tile\.corner \.readout\s*\{\s*display:\s*block/);
	});
});
