import { describe, expect, it } from "vitest";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import {
	createExpiryGuard,
	dieFacePlacement,
	dieFaceTransform,
	planChoreography,
	tileGridPosition,
} from "./choreography";

function rng(...faces: number[]): () => number {
	const values = faces.map((f) => (f - 1) / 6 + 0.01);
	let i = 0;
	return () => {
		const v = values[i];
		i += 1;
		if (v === undefined) throw new Error("rng exhausted");
		return v;
	};
}

describe("planChoreography", () => {
	it("worst case 12 tiles + warp stays <= 3200ms", () => {
		// Position 9, roll 12 -> lands 21 -> warp to 7.
		const state: GameState = {
			...createGame(2),
			players: createGame(2).players.map((p, i) => (i === 0 ? { ...p, position: 9 } : p)),
		};
		const plan = planChoreography(rollDiceAndMove(state, rng(6, 6)), false);
		expect(plan.beats.some((b) => b.type === "warp")).toBe(true);
		expect(plan.totalMs).toBeLessThanOrEqual(3200);
	});
	it("plain 12-tile flight stays <= 3200ms with arrival beat", () => {
		const state: GameState = {
			...createGame(2),
			players: createGame(2).players.map((p, i) => (i === 0 ? { ...p, position: 1 } : p)),
		};
		const plan = planChoreography(rollDiceAndMove(state, rng(6, 6)), false);
		expect(plan.totalMs).toBeLessThanOrEqual(3200);
		expect(plan.beats.at(-1)?.type).toBe("arrival");
	});
	it("reduced motion collapses to instant", () => {
		const result = rollDiceAndMove(createGame(2), rng(3, 4));
		expect(planChoreography(result, true)).toEqual({ beats: [], totalMs: 0 });
	});
});

describe("createExpiryGuard", () => {
	it("a newer claim invalidates the previous token's pending clear", () => {
		// REV-1 regression: the Earth-flyby clear scheduled for a payout
		// must not be cancelled by a later roll's claim, and a stale
		// timer must never clear state owned by a newer show.
		const guard = createExpiryGuard();
		const first = guard.claim();
		const second = guard.claim();
		expect(guard.isCurrent(first)).toBe(false);
		expect(guard.isCurrent(second)).toBe(true);
	});
	it("invalidate() clears all outstanding tokens", () => {
		const guard = createExpiryGuard();
		const token = guard.claim();
		guard.invalidate();
		expect(guard.isCurrent(token)).toBe(false);
	});
});

describe("die orientations", () => {
	it("all faces distinct and placement inverts show transform", () => {
		const shows = new Set<string>();
		for (let face = 1; face <= 6; face++) {
			const show = dieFaceTransform(face);
			const place = dieFacePlacement(face);
			shows.add(`${show.rotateX},${show.rotateY}`);
			expect((show.rotateX + place.rotateX) % 360).toBe(0);
			expect((show.rotateY + place.rotateY) % 360).toBe(0);
		}
		expect(shows.size).toBe(6);
		expect(() => dieFaceTransform(7)).toThrow(RangeError);
	});
});

describe("tileGridPosition", () => {
	it("maps all 28 indices distinctly in clockwise order", () => {
		const seen = new Set<string>();
		for (let i = 0; i < 28; i++) {
			const pos = tileGridPosition(i);
			seen.add(`${pos.col},${pos.row}`);
		}
		expect(seen.size).toBe(28);
		expect(tileGridPosition(0)).toEqual({ col: 7, row: 7 });
		expect(tileGridPosition(7)).toEqual({ col: 0, row: 7 });
		expect(tileGridPosition(14)).toEqual({ col: 0, row: 0 });
		expect(tileGridPosition(21)).toEqual({ col: 7, row: 0 });
		expect(tileGridPosition(27)).toEqual({ col: 7, row: 6 });
	});
});
