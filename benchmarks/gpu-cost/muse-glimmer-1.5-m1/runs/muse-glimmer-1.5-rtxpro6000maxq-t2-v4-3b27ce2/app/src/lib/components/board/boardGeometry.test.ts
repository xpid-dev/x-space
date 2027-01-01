import { describe, expect, it } from "vitest";
import { interiorRect, tileRects } from "./boardGeometry";

describe("tileRects", () => {
	it.each([
		[1440, 900],
		[768, 1024],
		[390, 844],
		[800, 800],
	])("returns 28 unique, in-bounds tiles for %ix%i", (w, h) => {
		const rects = tileRects(w, h);
		expect(rects).toHaveLength(28);
		const keys = new Set(rects.map((r) => `${r.left.toFixed(3)},${r.top.toFixed(3)}`));
		expect(keys.size).toBe(28);
		for (const r of rects) {
			expect(r.left).toBeGreaterThanOrEqual(0);
			expect(r.top).toBeGreaterThanOrEqual(0);
			expect(r.left + r.width).toBeLessThanOrEqual(100.01);
			expect(r.top + r.height).toBeLessThanOrEqual(100.01);
			expect(r.width).toBeGreaterThan(0);
			expect(r.height).toBeGreaterThan(0);
		}
	});
	it("places corners at the four extremes", () => {
		const r = tileRects(1440, 900);
		expect(r[0]?.left).toBeCloseTo(91.3, 0);
		expect(r[0]?.top).toBeCloseTo(84.4, 0);
		expect(r[7]?.left).toBe(0);
		expect(r[7]?.top).toBeCloseTo(84.4, 0);
		expect(r[14]).toMatchObject({ left: 0, top: 0 });
		expect(r[21]?.left).toBeCloseTo(91.3, 0);
		expect(r[21]?.top).toBe(0);
	});
	it("runs clockwise: bottom row shares a top, left column shares a left", () => {
		const r = tileRects(1000, 600);
		for (let i = 0; i < 8; i++) expect(r[i]?.top).toBe(r[0]?.top);
		for (let i = 7; i < 15; i++) expect(r[i]?.left).toBe(0);
		for (let i = 14; i < 22; i++) expect(r[i]?.top).toBe(0);
		for (let i = 21; i < 28; i++) expect(r[i]?.left).toBe(r[21]?.left);
	});
	it("adapts: interior is wider than tall on desktop, taller than wide on mobile", () => {
		const desktop = interiorRect(1440, 900);
		expect((desktop.width / 100) * 1440).toBeGreaterThan((desktop.height / 100) * 900);
		const mobile = interiorRect(390, 844);
		expect((mobile.height / 100) * 844).toBeGreaterThan((mobile.width / 100) * 390);
	});
	it("interior never overlaps the perimeter tiles", () => {
		const rects = tileRects(390, 844);
		const inner = interiorRect(390, 844);
		for (const r of rects) {
			const separated =
				r.left + r.width <= inner.left + 0.01 ||
				r.left >= inner.left + inner.width - 0.01 ||
				r.top + r.height <= inner.top + 0.01 ||
				r.top >= inner.top + inner.height - 0.01;
			expect(separated).toBe(true);
		}
	});
});
