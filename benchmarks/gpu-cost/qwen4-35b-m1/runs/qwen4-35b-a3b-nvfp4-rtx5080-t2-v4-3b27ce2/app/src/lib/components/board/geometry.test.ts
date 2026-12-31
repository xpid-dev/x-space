import { describe, expect, it } from "vitest";
import {
	type BoardGeometry,
	baySlot,
	computeGeometry,
	geometryModeFor,
	type Rect,
} from "./geometry";

function overlapArea(a: Rect, b: Rect): number {
	const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
	const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
	return w > 0 && h > 0 ? w * h : 0;
}

const VIEWPORTS: [number, number][] = [
	[1440, 900], // desktop landscape
	[768, 1024], // tablet portrait
	[390, 560], // mobile board area (HUD docked below)
	[800, 800], // square reference
	[2560, 1080], // ultrawide cap
	[320, 900], // extreme narrow
];

describe("geometryModeFor", () => {
	it("selects mode by container aspect", () => {
		expect(geometryModeFor(1.6)).toBe("landscape");
		expect(geometryModeFor(1.15)).toBe("landscape");
		expect(geometryModeFor(1.0)).toBe("square");
		expect(geometryModeFor(0.9)).toBe("portrait");
		expect(geometryModeFor(0.46)).toBe("portrait");
	});
});

describe("computeGeometry", () => {
	it.each(VIEWPORTS)("produces a valid frame at %i×%i", (areaW, areaH) => {
		const geo: BoardGeometry = computeGeometry(areaW, areaH);
		expect(geo.tiles).toHaveLength(28);
		expect(geo.width).toBeLessThanOrEqual(areaW);
		expect(geo.height).toBeLessThanOrEqual(areaH);
		expect(geo.width).toBeGreaterThan(0);
		expect(geo.height).toBeGreaterThan(0);

		// Every tile rect stays inside the frame.
		for (const tile of geo.tiles) {
			expect(tile.x).toBeGreaterThanOrEqual(-0.001);
			expect(tile.y).toBeGreaterThanOrEqual(-0.001);
			expect(tile.x + tile.w).toBeLessThanOrEqual(geo.width + 0.001);
			expect(tile.y + tile.h).toBeLessThanOrEqual(geo.height + 0.001);
			expect(tile.w).toBeGreaterThan(0);
			expect(tile.h).toBeGreaterThan(0);
		}

		// No two tiles overlap (edges may touch, areas may not).
		for (let i = 0; i < geo.tiles.length; i += 1) {
			for (let j = i + 1; j < geo.tiles.length; j += 1) {
				const a = geo.tiles[i];
				const b = geo.tiles[j];
				if (!a || !b) continue;
				// Float rounding can produce sub-pixel² slivers at shared edges;
				// anything under 0.001 px² counts as touching, not overlapping.
				expect(overlapArea(a, b), `tiles ${a.index}/${b.index} overlap`).toBeLessThan(0.001);
			}
		}

		// The Command Deck void sits inside the frame and touches no tile.
		const voidRect = geo.voidRect;
		expect(voidRect.x).toBeGreaterThanOrEqual(0);
		expect(voidRect.y).toBeGreaterThanOrEqual(0);
		expect(voidRect.x + voidRect.w).toBeLessThanOrEqual(geo.width + 0.001);
		expect(voidRect.y + voidRect.h).toBeLessThanOrEqual(geo.height + 0.001);
		for (const tile of geo.tiles) {
			expect(overlapArea(voidRect, tile), `void overlaps tile ${tile.index}`).toBeLessThan(0.001);
		}
	});

	it("anchors corners: Earth BR, Alpha BL, Black Hole TL, Beta TR", () => {
		for (const [areaW, areaH] of VIEWPORTS) {
			const geo = computeGeometry(areaW, areaH);
			const [earth, alpha, hole, beta] = [geo.tiles[0], geo.tiles[7], geo.tiles[14], geo.tiles[21]];
			if (!earth || !alpha || !hole || !beta) throw new Error("missing corner tile");
			// Earth: bottom-right.
			expect(earth.x + earth.w).toBeCloseTo(geo.width, 1);
			expect(earth.y + earth.h).toBeCloseTo(geo.height, 1);
			// Wormhole Alpha: bottom-left.
			expect(alpha.x).toBeCloseTo(0, 3);
			expect(alpha.y + alpha.h).toBeCloseTo(geo.height, 1);
			// Black Hole: top-left.
			expect(hole.x).toBeCloseTo(0, 3);
			expect(hole.y).toBeCloseTo(0, 3);
			// Wormhole Beta: top-right.
			expect(beta.x + beta.w).toBeCloseTo(geo.width, 1);
			expect(beta.y).toBeCloseTo(0, 3);
		}
	});

	it("runs the ring clockwise: 0→7 along the bottom, 14→21 along the top", () => {
		const geo = computeGeometry(1440, 900);
		expect(geo.mode).toBe("landscape");
		const bottom = geo.tiles.filter((t) => t.y > geo.height - geo.cornerH - 0.001);
		const indices = bottom.map((t) => t.index).sort((a, b) => a - b);
		expect(indices).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		const top = geo.tiles.filter((t) => t.y < 0.001);
		expect(top.map((t) => t.index).sort((a, b) => a - b)).toEqual([14, 15, 16, 17, 18, 19, 20, 21]);
	});

	it("keeps mobile tiles touch-friendly (≥44px on the short edge)", () => {
		const geo = computeGeometry(390, 560);
		expect(geo.mode).toBe("portrait");
		for (const tile of geo.tiles) {
			expect(Math.min(tile.w, tile.h), `tile ${tile.index} too small`).toBeGreaterThanOrEqual(44);
		}
	});
});

describe("baySlot", () => {
	it("places four distinct, in-tile docking slots", () => {
		const geo = computeGeometry(800, 800);
		const tile = geo.tiles[0];
		if (!tile) throw new Error("missing tile");
		const slots = [0, 1, 2, 3].map((s) => baySlot(tile, s));
		const seen = new Set(slots.map((s) => `${Math.round(s.cx)}:${Math.round(s.cy)}`));
		expect(seen.size).toBe(4);
		for (const slot of slots) {
			expect(slot.size).toBeGreaterThan(0);
			expect(slot.cx).toBeGreaterThan(tile.x);
			expect(slot.cx).toBeLessThan(tile.x + tile.w);
			expect(slot.cy).toBeGreaterThan(tile.y);
			expect(slot.cy).toBeLessThan(tile.y + tile.h);
		}
		// Slots never overlap each other within the bay.
		for (let i = 0; i < slots.length; i += 1) {
			for (let j = i + 1; j < slots.length; j += 1) {
				const a = slots[i];
				const b = slots[j];
				if (!a || !b) continue;
				const dx = Math.abs(a.cx - b.cx);
				const dy = Math.abs(a.cy - b.cy);
				expect(dx + dy).toBeGreaterThanOrEqual(a.size - 0.001); // touching ≠ overlapping
			}
		}
	});
});
