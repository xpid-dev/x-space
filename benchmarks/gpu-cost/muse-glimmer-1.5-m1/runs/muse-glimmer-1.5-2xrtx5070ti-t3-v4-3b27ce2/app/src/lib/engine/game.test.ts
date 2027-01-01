import { describe, expect, it } from "vitest";
import { BOARD, spaceAt } from "./board.js";
import { createGame, endTurn, escapeBlackHoleByPayment, rollDiceAndMove } from "./game.js";
import { BLACK_HOLE_ESCAPE_COST, FLEETS, type GameState, STARTING_CREDITS } from "./types.js";

function atPosition(state: GameState, pos: number): GameState {
	const players = state.players.map((p, i) => (i === 0 ? { ...p, position: pos } : p));
	return { ...state, players };
}

function creditsOf(state: GameState): number {
	return (state.players[0] as { credits: number }).credits;
}

describe("board", () => {
	it("has 28 spaces in canonical order with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(28);
		BOARD.forEach((s, i) => {
			expect(s.index).toBe(i);
		});
		expect(spaceAt(0)).toMatchObject({ name: "Earth", cornerId: "earth" });
		expect(spaceAt(7)).toMatchObject({ name: "Wormhole Alpha", cornerId: "wormhole-alpha" });
		expect(spaceAt(14)).toMatchObject({ name: "Black Hole", cornerId: "black-hole" });
		expect(spaceAt(21)).toMatchObject({ name: "Wormhole Beta", cornerId: "wormhole-beta" });
		expect(spaceAt(27)).toMatchObject({ name: "The Moon" });
		expect(spaceAt(28)).toBe(spaceAt(0));
	});
});

describe("createGame", () => {
	it.each([2, 3, 4] as const)("creates %i players at Earth with starting credits", (n) => {
		const g = createGame(n);
		expect(g.players).toHaveLength(n);
		expect(g.currentPlayerIndex).toBe(0);
		for (const [i, p] of g.players.entries()) {
			expect(p.position).toBe(0);
			expect(p.credits).toBe(STARTING_CREDITS);
			expect(p.inBlackHole).toBe(false);
			expect(p.name).toBe(FLEETS[i]?.name);
		}
	});
	it("rejects invalid player counts", () => {
		expect(() => createGame(1 as never)).toThrow(RangeError);
		expect(() => createGame(5 as never)).toThrow(RangeError);
	});
});

describe("endTurn rotation", () => {
	it.each([2, 3, 4] as const)("rotates through %i players and wraps", (n) => {
		let g = createGame(n);
		for (let k = 0; k < n; k++) {
			expect(g.currentPlayerIndex).toBe(k);
			g = endTurn(g);
		}
		expect(g.currentPlayerIndex).toBe(0);
	});
	it("does not move ships or change credits, and clears lastMove", () => {
		const g = rollDiceAndMove(createGame(2), { dice: [2, 1] });
		const next = endTurn(g);
		expect(next.players).toEqual(g.players);
		expect(next.lastMove).toBeNull();
	});
});

describe("movement & Earth payout", () => {
	it("advances (pos + roll) % 28 and records the stepped path", () => {
		const g = rollDiceAndMove(atPosition(createGame(2), 26), { dice: [1, 2] });
		expect(g.players[0]?.position).toBe(1);
		expect(g.lastMove?.path).toEqual([27, 0, 1]);
		expect(g.lastMove?.passedEarth).toBe(true);
	});
	it("pays +200 exactly once when passing Earth (26 -> 2)", () => {
		const g = rollDiceAndMove(atPosition(createGame(2), 26), { dice: [2, 2] });
		expect(g.players[0]?.position).toBe(2);
		expect(creditsOf(g)).toBe(STARTING_CREDITS + 200);
	});
	it("pays +200 when landing on Earth", () => {
		const g = rollDiceAndMove(atPosition(createGame(2), 25), { dice: [1, 2] });
		expect(g.players[0]?.position).toBe(0);
		expect(creditsOf(g)).toBe(STARTING_CREDITS + 200);
	});
	it("does not pay when the path does not cross Earth", () => {
		const g = rollDiceAndMove(atPosition(createGame(2), 2), { dice: [1, 1] });
		expect(g.players[0]?.position).toBe(4);
		expect(creditsOf(g)).toBe(STARTING_CREDITS);
	});
	it("does not pay when starting on Earth and moving away", () => {
		const g = rollDiceAndMove(createGame(2), { dice: [1, 1] });
		expect(creditsOf(g)).toBe(STARTING_CREDITS);
	});
	it("does not mutate the input state", () => {
		const before = createGame(2);
		const snapshot = JSON.stringify(before);
		rollDiceAndMove(before, { dice: [3, 3] });
		expect(JSON.stringify(before)).toBe(snapshot);
	});
	it("uses injected dice deterministically and validates them", () => {
		const a = rollDiceAndMove(createGame(2), { dice: [1, 2] });
		const b = rollDiceAndMove(createGame(2), { dice: [1, 2] });
		expect(a).toEqual(b);
		expect(() => rollDiceAndMove(createGame(2), { dice: [0, 3] })).toThrow(RangeError);
		expect(() => rollDiceAndMove(createGame(2), { dice: [3, 7] })).toThrow(RangeError);
	});
	it("derives dice from rng as two floor(rng()*6)+1 draws", () => {
		const draws = [0.0, 0.99];
		const g = rollDiceAndMove(createGame(2), { rng: () => draws.shift() as number });
		expect(g.lastRoll).toEqual([1, 6]);
		expect(g.players[0]?.position).toBe(21); // 1+6 lands on 7, warps to 21
		expect(() => rollDiceAndMove(createGame(2), { rng: () => 1 })).toThrow(RangeError);
	});
});

describe("wormholes", () => {
	it("7 warps to 21 without an Earth payout", () => {
		const g = rollDiceAndMove(atPosition(createGame(2), 5), { dice: [1, 1] });
		expect(g.players[0]?.position).toBe(21);
		expect(g.lastMove?.warp).toEqual({ from: 7, to: 21 });
		expect(g.lastMove?.path).toEqual([6, 7, 21]);
		expect(g.lastMove?.passedEarth).toBe(false);
		expect(creditsOf(g)).toBe(STARTING_CREDITS);
	});
	it("21 warps to 7 with an Earth payout", () => {
		const g = rollDiceAndMove(atPosition(createGame(2), 19), { dice: [1, 1] });
		expect(g.players[0]?.position).toBe(7);
		expect(g.lastMove?.warp).toEqual({ from: 21, to: 7 });
		expect(g.lastMove?.passedEarth).toBe(true);
		expect(creditsOf(g)).toBe(STARTING_CREDITS + 200);
	});
	it("warp pays Earth only once when the initial steps also wrapped", () => {
		// 23 + 12 = 7 (passing Earth), then warp 7 -> 21.
		const g = rollDiceAndMove(atPosition(createGame(2), 23), { dice: [6, 6] });
		expect(g.players[0]?.position).toBe(21);
		expect(creditsOf(g)).toBe(STARTING_CREDITS + 200);
	});
	it("passing through a wormhole does not warp", () => {
		const g = rollDiceAndMove(atPosition(createGame(2), 5), { dice: [2, 2] });
		expect(g.players[0]?.position).toBe(9);
		expect(g.lastMove?.warp).toBeNull();
	});
});

describe("Black Hole", () => {
	function trapped(): GameState {
		return rollDiceAndMove(atPosition(createGame(2), 12), { dice: [1, 1] });
	}
	it("traps only on an exact landing", () => {
		const g = trapped();
		expect(g.players[0]?.position).toBe(14);
		expect(g.players[0]?.inBlackHole).toBe(true);
		expect(g.players[0]?.blackHoleTurns).toBe(0);
		const through = rollDiceAndMove(atPosition(createGame(2), 12), { dice: [2, 2] });
		expect(through.players[0]?.inBlackHole).toBe(false);
		expect(through.players[0]?.position).toBe(16);
	});
	it("non-doubles stay trapped and increment turns", () => {
		const g = rollDiceAndMove(trapped(), { dice: [1, 2] });
		expect(g.players[0]?.position).toBe(14);
		expect(g.players[0]?.inBlackHole).toBe(true);
		expect(g.players[0]?.blackHoleTurns).toBe(1);
		expect(g.lastMove?.path).toEqual([]);
		expect(g.lastMove?.trapped).toBe(true);
	});
	it("doubles escape and move normally", () => {
		const g = rollDiceAndMove(trapped(), { dice: [2, 2] });
		expect(g.players[0]?.inBlackHole).toBe(false);
		expect(g.players[0]?.position).toBe(18);
		expect(g.lastMove?.escaped).toBe("doubles");
	});
	it("auto-pays 50 CR on the 3rd trapped attempt and frees in place", () => {
		let g = trapped();
		g = rollDiceAndMove(g, { dice: [1, 2] }); // 1
		g = rollDiceAndMove(g, { dice: [1, 2] }); // 2
		const creditsBefore = creditsOf(g);
		g = rollDiceAndMove(g, { dice: [1, 2] }); // 3 -> pay
		expect(g.players[0]?.inBlackHole).toBe(false);
		expect(g.players[0]?.position).toBe(14);
		expect(creditsOf(g)).toBe(creditsBefore - BLACK_HOLE_ESCAPE_COST);
		expect(g.lastMove?.escaped).toBe("paid");
	});
	it("unaffordable auto-pay stays trapped with turns capped at 3", () => {
		const poor = rollDiceAndMove(
			{
				...trapped(),
				players: trapped().players.map((p, i) => (i === 0 ? { ...p, credits: 49 } : p)),
			},
			{ dice: [1, 2] },
		);
		// First non-double from a fresh trap: turn 1. Drive to cap.
		let g = poor;
		g = rollDiceAndMove(g, { dice: [1, 2] });
		g = rollDiceAndMove(g, { dice: [1, 2] });
		expect(g.players[0]?.inBlackHole).toBe(true);
		expect(g.players[0]?.blackHoleTurns).toBe(3);
		expect(creditsOf(g)).toBe(49);
	});
	it("voluntary payment frees in place; unaffordable or untrapped returns null", () => {
		const paid = escapeBlackHoleByPayment(trapped());
		expect(paid?.players[0]?.inBlackHole).toBe(false);
		expect(paid?.players[0]?.position).toBe(14);
		expect(paid && creditsOf(paid)).toBe(STARTING_CREDITS - BLACK_HOLE_ESCAPE_COST);
		expect(escapeBlackHoleByPayment(createGame(2))).toBeNull();
		const poor = {
			...trapped(),
			players: trapped().players.map((p, i) => (i === 0 ? { ...p, credits: 10 } : p)),
		};
		expect(escapeBlackHoleByPayment(poor)).toBeNull();
	});
});
