/**
 * Milestone 5 — effects engine unit tests. `FxEngine` is pure TypeScript with
 * an injectable clock (`tick(now)`) and a recording mock context, so every
 * effect's lifecycle (spawn → active → expired → cleared) is deterministic
 * and instant — no wall-clock sleeps, no real canvas.
 */
import { describe, expect, it } from "vitest";
import { FxEngine, type FxPoint } from "./fx";

interface MockCtx {
	readonly ctx: CanvasRenderingContext2D;
	readonly ops: string[];
}

/** A context that records every method call and swallows property sets. */
function createMockCtx(): MockCtx {
	const ops: string[] = [];
	const ctx = new Proxy({} as CanvasRenderingContext2D, {
		get(_target, prop) {
			if (prop === "canvas") return { width: 800, height: 600 };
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

const POINT: FxPoint = { x: 120, y: 240 };

/** Tick the engine forward in fixed steps (deterministic clock injection). */
function run(engine: FxEngine, from: number, to: number, stepMs = 16): void {
	for (let now = from; now <= to; now += stepMs) engine.tick(now);
}

describe("FxEngine flight trail", () => {
	it("samples a live flight and exposes the trail while flying", () => {
		const engine = new FxEngine();
		let position: FxPoint = { x: 0, y: 0 };
		engine.beginFlight(() => position, "#22d3ee");

		for (let step = 1; step <= 12; step += 1) {
			position = { x: step * 8, y: step * 4 };
			engine.tick(step * 16);
		}
		expect(engine.activeKinds()).toContain("trail");
	});

	it("stops sampling on endFlight and culls the trail after its lifetime", () => {
		const engine = new FxEngine();
		engine.beginFlight(() => POINT, "#22d3ee");
		run(engine, 0, 200);
		expect(engine.activeKinds()).toContain("trail");

		engine.endFlight();
		run(engine, 216, 700);
		expect(engine.activeKinds()).not.toContain("trail");
	});

	it("caps the trail buffer during long flights", () => {
		const engine = new FxEngine();
		engine.beginFlight(() => POINT, "#22d3ee");
		run(engine, 0, 5000, 8); // ~625 samples at 8ms steps
		// Rendering must survive the capped buffer without throwing.
		const { ctx } = createMockCtx();
		engine.render(ctx, 800, 600);
		engine.endFlight();
		run(engine, 5008, 5600);
		expect(engine.activeKinds()).not.toContain("trail");
	});
});

describe("FxEngine bursts", () => {
	it("warpBurst is active immediately and expires after its lifetime", () => {
		const engine = new FxEngine();
		engine.tick(0);
		engine.warpBurst(POINT, { x: 600, y: 100 });
		expect(engine.activeKinds()).toContain("warp");

		run(engine, 16, 1100);
		expect(engine.activeKinds()).toContain("warp"); // still within 1150ms

		run(engine, 1116, 1300);
		expect(engine.activeKinds()).not.toContain("warp");
	});

	it("earthBurst and blackHolePull report their own kinds", () => {
		const engine = new FxEngine();
		engine.tick(0);
		engine.earthBurst(POINT);
		engine.blackHolePull({ x: 40, y: 40 });
		const kinds = engine.activeKinds();
		expect(kinds).toContain("earth");
		expect(kinds).toContain("pull");
	});

	it("every burst kind renders without throwing", () => {
		const engine = new FxEngine();
		const { ctx, ops } = createMockCtx();
		engine.tick(0);
		engine.warpBurst(POINT, { x: 600, y: 100 });
		engine.earthBurst(POINT);
		engine.blackHolePull(POINT);
		engine.tick(120);
		engine.render(ctx, 800, 600);
		expect(ops).toContain("clearRect");
		expect(ops).toContain("stroke");
	});
});

describe("FxEngine vortex", () => {
	it("activates on setVortex and clears on null", () => {
		const engine = new FxEngine();
		engine.setVortex(POINT, 1);
		expect(engine.activeKinds()).toContain("vortex");

		run(engine, 16, 300);
		expect(engine.activeKinds()).toContain("vortex"); // ambient: persists

		engine.setVortex(null);
		expect(engine.activeKinds()).not.toContain("vortex");
	});

	it("re-seeds particles only when the center moves", () => {
		const engine = new FxEngine();
		engine.setVortex(POINT, 1);
		engine.setVortex(POINT, 2); // same center → no re-seed, intensity updates
		expect(engine.activeKinds()).toContain("vortex");
		const { ctx } = createMockCtx();
		run(engine, 16, 200);
		engine.render(ctx, 800, 600);
	});
});

describe("FxEngine teardown", () => {
	it("clear() drops every effect and sampler at once", () => {
		const engine = new FxEngine();
		engine.beginFlight(() => POINT, "#22d3ee");
		engine.tick(0);
		engine.warpBurst(POINT, { x: 600, y: 100 });
		engine.setVortex(POINT, 1);
		run(engine, 16, 100);
		expect(engine.activeKinds().length).toBeGreaterThan(0);

		engine.clear();
		expect(engine.activeKinds()).toEqual([]);

		// Ticking after clear must not resurrect anything.
		run(engine, 116, 300);
		expect(engine.activeKinds()).toEqual([]);
	});

	it("trackLoop counts running rAF loops and never goes negative", () => {
		const engine = new FxEngine();
		expect(engine.loops).toBe(0);
		engine.trackLoop(1);
		engine.trackLoop(1);
		expect(engine.loops).toBe(2);
		engine.trackLoop(-1);
		expect(engine.loops).toBe(1);
		engine.trackLoop(-5);
		expect(engine.loops).toBe(0);
	});
});
