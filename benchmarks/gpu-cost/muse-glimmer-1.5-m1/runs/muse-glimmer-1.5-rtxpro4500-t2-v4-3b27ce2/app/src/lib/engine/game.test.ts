import { describe, expect, it } from "vitest";
import { SPACES } from "./board";
import { createGame, endTurn, payBlackHoleEscape, rollDiceAndMove } from "./game";
import type { GameState } from "./types";

const roll = (s: GameState, dice: readonly [number, number]) => rollDiceAndMove(s, { dice });

function at(state: GameState, position: number, credits = 1500): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, position, credits } : p)),
	};
}

describe("board", () => {
	it("has 28 spaces in ring order with corners fixed", () => {
		expect(SPACES).toHaveLength(28);
		expect(SPACES.map((s) => s.index)).toEqual(Array.from({ length: 28 }, (_, i) => i));
		expect(SPACES[0]).toMatchObject({ name: "Earth", kind: "corner", cornerId: "earth" });
		expect(SPACES[7]).toMatchObject({ cornerId: "wormhole-alpha" });
		expect(SPACES[14]).toMatchObject({ cornerId: "black-hole" });
		expect(SPACES[21]).toMatchObject({ cornerId: "wormhole-beta" });
		expect(SPACES[27]).toMatchObject({ name: "The Moon", kind: "property", price: 400 });
		expect(SPACES.filter((s) => s.kind === "property")).toHaveLength(16);
		expect(SPACES.filter((s) => s.kind === "galaxy")).toHaveLength(4);
		expect(SPACES.filter((s) => s.kind === "card")).toHaveLength(4);
		const sectors = new Set(SPACES.filter((s) => s.kind === "property").map((s) => s.sectorId));
		expect(sectors.size).toBe(8);
		for (const s of SPACES.filter((x) => x.kind === "property")) {
			expect(s.rentTiers).toHaveLength(5);
			expect(s.rentTiers[4]).toBeGreaterThan(s.rentTiers[0]);
		}
	});
});

describe("createGame", () => {
	it("initializes 2-4 players at Earth with 1500 CR", () => {
		for (const n of [2, 3, 4] as const) {
			const g = createGame(n);
			expect(g.players).toHaveLength(n);
			expect(g.players.every((p) => p.position === 0 && p.credits === 1500 && !p.inBlackHole)).toBe(
				true,
			);
			expect(new Set(g.players.map((p) => p.hull)).size).toBe(n);
			expect(g.currentPlayerIndex).toBe(0);
		}
	});
	it("rejects counts outside 2-4", () => {
		expect(() => createGame(1)).toThrow(RangeError);
		expect(() => createGame(5)).toThrow(RangeError);
	});
});

describe("turn rotation", () => {
	it("rotates and wraps for 2, 3 and 4 players, preserving lastEvent", () => {
		for (const n of [2, 3, 4] as const) {
			let g = createGame(n);
			g = roll(g, [1, 2]);
			const ev = g.lastEvent;
			for (let i = 0; i < n; i++) g = endTurn(g);
			expect(g.currentPlayerIndex).toBe(0);
			expect(g.lastEvent).toBe(ev);
		}
	});
});

describe("movement & Earth payout", () => {
	it("moves (pos+total) % 28 and pays +200 on wrap 26 -> 2", () => {
		const g = roll(at(createGame(2), 26), [1, 3]);
		expect(g.players[0]?.position).toBe(2);
		expect(g.players[0]?.credits).toBe(1700);
		expect(g.lastEvent?.earthPayout).toBe(true);
		expect(g.lastEvent?.dicePath).toEqual([27, 0, 1, 2]);
	});
	it("pays when landing on Earth exactly", () => {
		const g = roll(at(createGame(2), 25), [1, 2]);
		expect(g.players[0]?.position).toBe(0);
		expect(g.players[0]?.credits).toBe(1700);
	});
	it("does not pay without crossing Earth", () => {
		const g = roll(at(createGame(2), 10), [2, 3]);
		expect(g.players[0]?.position).toBe(15);
		expect(g.players[0]?.credits).toBe(1500);
	});
	it("does not mutate input and validates dice/rng", () => {
		const g0 = createGame(2);
		const g1 = roll(g0, [3, 3]);
		expect(g0.players[0]?.position).toBe(0);
		expect(g1.players[0]?.position).toBe(6);
		expect(() => roll(g0, [0, 3])).toThrow(RangeError);
		expect(() => roll(g0, [3, 7])).toThrow(RangeError);
		expect(() => rollDiceAndMove(g0, { rng: () => 2 })).toThrow(RangeError);
		expect(() => rollDiceAndMove(g0)).toThrow(RangeError);
		const seq = [0, 0.999];
		const g2 = rollDiceAndMove(g0, { rng: () => seq.shift() ?? 0 });
		expect(g2.lastEvent?.dice).toEqual([1, 6]);
	});
});

describe("wormholes", () => {
	it("7 -> 21 without payout", () => {
		const g = roll(at(createGame(2), 5), [1, 1]);
		expect(g.players[0]?.position).toBe(21);
		expect(g.players[0]?.credits).toBe(1500);
		expect(g.lastEvent).toMatchObject({ warp: { from: 7, to: 21 }, earthPayout: false, to: 21 });
		expect(g.lastEvent?.dicePath).toEqual([6, 7]);
	});
	it("21 -> 7 with +200 payout", () => {
		const g = roll(at(createGame(2), 19), [1, 1]);
		expect(g.players[0]?.position).toBe(7);
		expect(g.players[0]?.credits).toBe(1700);
		expect(g.lastEvent).toMatchObject({ warp: { from: 21, to: 7 }, earthPayout: true });
	});
	it("dice-wrap into 7 pays exactly once (no double count with warp)", () => {
		const g = roll(at(createGame(2), 26), [3, 6]);
		expect(g.players[0]?.position).toBe(21);
		expect(g.players[0]?.credits).toBe(1700);
		expect(g.lastEvent?.earthPayout).toBe(true);
	});
	it("passing a wormhole does not warp", () => {
		const g = roll(at(createGame(2), 6), [2, 2]);
		expect(g.players[0]?.position).toBe(10);
		expect(g.lastEvent?.warp).toBeNull();
	});
});

describe("black hole", () => {
	const trapped = (): GameState => {
		const g = roll(at(createGame(2), 12), [1, 1]);
		expect(g.players[0]?.inBlackHole).toBe(true);
		return g;
	};
	it("landing on 14 traps; passing does not", () => {
		expect(roll(at(createGame(2), 13), [1, 2]).players[0]?.inBlackHole).toBe(false);
		const g = trapped();
		expect(g.players[0]?.blackHoleTurns).toBe(0);
		expect(g.lastEvent?.trapped).toBe("entered");
	});
	it("doubles escape free and move, applying landing effects", () => {
		const g = roll(trapped(), [2, 2]);
		expect(g.players[0]?.inBlackHole).toBe(false);
		expect(g.players[0]?.position).toBe(18);
		expect(g.lastEvent?.trapped).toBe("escaped-doubles");
	});
	it("non-doubles stays and increments attempts", () => {
		const g = roll(trapped(), [1, 2]);
		expect(g.players[0]?.inBlackHole).toBe(true);
		expect(g.players[0]?.blackHoleTurns).toBe(1);
		expect(g.lastEvent).toMatchObject({ trapped: "stayed", dicePath: [], to: 14 });
	});
	it("manual pay frees without moving for 50 CR; unaffordable/untrapped is a no-op", () => {
		const paid = payBlackHoleEscape(trapped());
		expect(paid.players[0]).toMatchObject({ inBlackHole: false, credits: 1450, position: 14 });
		expect(paid.lastEvent?.trapped).toBe("escaped-payment");
		const poor = {
			...trapped(),
			players: trapped().players.map((p, i) => (i === 0 ? { ...p, credits: 49 } : p)),
		};
		expect(payBlackHoleEscape(poor)).toBe(poor);
		const free = createGame(2);
		expect(payBlackHoleEscape(free)).toBe(free);
	});
	it("third non-doubles attempt auto-pays if affordable, retries when broke", () => {
		let g = trapped();
		g = roll(g, [1, 2]);
		g = roll(g, [1, 2]);
		g = roll(g, [1, 2]);
		expect(g.players[0]).toMatchObject({ inBlackHole: false, credits: 1450 });
		expect(g.lastEvent?.trapped).toBe("escaped-payment");
		let broke = {
			...trapped(),
			players: trapped().players.map((p, i) => (i === 0 ? { ...p, credits: 40 } : p)),
		};
		broke = roll(broke, [1, 2]);
		broke = roll(broke, [1, 2]);
		broke = roll(broke, [1, 2]);
		expect(broke.players[0]?.inBlackHole).toBe(true);
		expect(broke.players[0]?.blackHoleTurns).toBe(3);
		broke = roll(broke, [1, 2]);
		expect(broke.players[0]?.blackHoleTurns).toBe(4);
	});
	it("trap persists across endTurn", () => {
		expect(endTurn(trapped()).players[0]?.inBlackHole).toBe(true);
	});
});
