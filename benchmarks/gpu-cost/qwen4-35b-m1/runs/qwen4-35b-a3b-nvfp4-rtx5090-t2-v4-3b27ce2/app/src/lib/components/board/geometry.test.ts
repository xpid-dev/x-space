import { describe, expect, it } from "vitest";
import { BOARD_METRICS, COMPACT_TILE, COMPACT_VIEWPORT_PX } from "./geometry";

/**
 * Tile-metrics mirror contract: Board.svelte places ship tokens analytically
 * from these ratios while Tile.svelte/Board.svelte CSS splits each tile into
 * ribbon / name body / 2×2 dock with the same numbers. Drift between the two
 * would desync token placement from the rendered tile bands.
 */
describe("board tile metrics mirror", () => {
	it("base and compact vertical splits each sum to exactly 1", () => {
		expect(
			BOARD_METRICS.ribbonRatio + BOARD_METRICS.bodyRatio + BOARD_METRICS.dockRatio,
		).toBeCloseTo(1, 10);
		expect(COMPACT_TILE.ribbonRatio + COMPACT_TILE.bodyRatio + COMPACT_TILE.dockRatio).toBeCloseTo(
			1,
			10,
		);
	});

	it("compact tiles trade ribbon + dock height for a taller name body", () => {
		expect(COMPACT_TILE.bodyRatio).toBeGreaterThan(BOARD_METRICS.bodyRatio);
		expect(COMPACT_TILE.ribbonRatio).toBeLessThan(BOARD_METRICS.ribbonRatio);
		expect(COMPACT_TILE.dockRatio).toBeLessThan(BOARD_METRICS.dockRatio);
	});

	it("compact chrome stays positive and denser than base", () => {
		expect(COMPACT_TILE.pad).toBeGreaterThan(0);
		expect(COMPACT_TILE.gap).toBeGreaterThan(0);
		expect(COMPACT_TILE.pad).toBeLessThan(BOARD_METRICS.pad);
		expect(COMPACT_TILE.gap).toBeLessThan(BOARD_METRICS.gap);
	});

	it("compact breakpoint is a plausible phone/tablet boundary", () => {
		expect(COMPACT_VIEWPORT_PX).toBeGreaterThan(390);
		expect(COMPACT_VIEWPORT_PX).toBeLessThan(768);
	});
});
