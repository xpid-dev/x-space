/**
 * Milestone 5 — starfield renderer unit tests. The renderer is pure apart
 * from the optional nebula pre-render (skipped without a DOM), so star budget,
 * wrap-around rendering, pointer parallax and the performance guardrail are
 * all deterministic under a recording mock context.
 */
import { describe, expect, it } from "vitest";
import { Starfield } from "./backdrop";

interface MockCtx {
	readonly ctx: CanvasRenderingContext2D;
	readonly ops: string[];
}

function createMockCtx(): MockCtx {
	const ops: string[] = [];
	const ctx = new Proxy({} as CanvasRenderingContext2D, {
		get(_target, prop) {
			if (prop === "canvas") return { width: 1440, height: 900 };
			return (..._args: unknown[]) => {
				ops.push(String(prop));
			};
		},
		set() {
			return true;
		},
	});
	return { ctx, ops };
}

describe("Starfield", () => {
	it("builds a star budget scaled to the viewport", () => {
		const field = new Starfield();
		field.resize(1440, 900);
		// 1440×900 / 9000 ≈ 144 stars, clamped to [70, 280].
		expect(field.starCount).toBeGreaterThanOrEqual(70);
		expect(field.starCount).toBeLessThanOrEqual(280);
		expect(field.starCount).toBeGreaterThan(100);
	});

	it("renders without a DOM (nebula pre-render is skipped)", () => {
		const field = new Starfield();
		field.resize(800, 600);
		const { ctx, ops } = createMockCtx();
		field.update(16);
		field.render(ctx);
		expect(ops).toContain("clearRect");
		expect(ops).toContain("fillRect");
	});

	it("does nothing before the first resize", () => {
		const field = new Starfield();
		const { ctx, ops } = createMockCtx();
		field.render(ctx);
		expect(ops).toEqual([]);
	});

	it("advances the simulation and eases pointer parallax without throwing", () => {
		const field = new Starfield();
		field.resize(1024, 768);
		const { ctx } = createMockCtx();
		field.setPointer(0.8, -0.6);
		for (let frame = 0; frame < 120; frame += 1) {
			field.update(16.7);
			field.render(ctx);
		}
		// Still rendering healthy frames after two simulated seconds.
		expect(field.starCount).toBeGreaterThan(0);
	});

	it("sheds half the stars once when frame times stay sluggish", () => {
		const field = new Starfield();
		field.resize(1440, 900);
		const before = field.starCount;
		expect(field.isDegraded).toBe(false);

		// ~40ms frames: the EMA crosses the 27ms guardrail and 90 slow frames pass.
		for (let frame = 0; frame < 220; frame += 1) {
			field.noteFrame(40);
		}
		expect(field.isDegraded).toBe(true);
		expect(field.starCount).toBeLessThan(before);

		// Degradation is sticky — further slow frames never rebuild the budget.
		for (let frame = 0; frame < 50; frame += 1) {
			field.noteFrame(40);
		}
		expect(field.starCount).toBeLessThan(before);
	});

	it("keeps full budget on healthy frame times", () => {
		const field = new Starfield();
		field.resize(1440, 900);
		const before = field.starCount;
		for (let frame = 0; frame < 220; frame += 1) {
			field.noteFrame(16.7);
		}
		expect(field.isDegraded).toBe(false);
		expect(field.starCount).toBe(before);
	});

	it("rebuilds stars on resize", () => {
		const field = new Starfield();
		field.resize(800, 600);
		const small = field.starCount;
		field.resize(1600, 1000);
		expect(field.starCount).toBeGreaterThan(small);
	});
});
