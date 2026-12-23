import { describe, expect, it } from "vitest";
import { BOARD } from "./board";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	EARTH_GRANT,
	endTurn,
	isDoubles,
	payFuelAndRelease,
	rollDice,
	rollDiceAndMove,
	START_CREDITS,
	settleTurn,
} from "./game";
import type { DiceRoll, GameState, Player, PlayerCount } from "./types";

const roll = (d1: number, d2: number): DiceRoll => [d1, d2];

function active(state: GameState): Player {
	return state.players[state.currentPlayerIndex];
}

/** Places a specific player on a ring index (test setup helper). */
function withPosition(state: GameState, playerIndex: number, position: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === playerIndex ? { ...p, position } : p)),
	};
}

/** Traps the active player on the Black Hole (test setup helper). */
function trapPlayer(state: GameState): GameState {
	return {
		...state,
		players: state.players.map((p) => ({
			...p,
			position: 14,
			inBlackHole: true,
			blackHoleTurns: 0,
		})),
	};
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("initializes a %i-player match on Earth", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.dice).toBeNull();
		expect(state.turnCount).toBe(0);
		for (const player of state.players) {
			expect(player.position).toBe(0);
			expect(player.credits).toBe(START_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
			expect(player.isEliminated).toBe(false);
		}
		// Unique ids and names.
		expect(new Set(state.players.map((p) => p.id)).size).toBe(count);
		expect(new Set(state.players.map((p) => p.name)).size).toBe(count);
	});

	it("rejects unsupported player counts", () => {
		expect(() => createGame(1 as PlayerCount)).toThrow();
		expect(() => createGame(5 as PlayerCount)).toThrow();
	});
});

describe("basic movement", () => {
	it("advances the active player clockwise by the roll total", () => {
		const state = rollDiceAndMove(createGame(2), roll(1, 2));
		expect(active(state).position).toBe(3);
		expect(active(state).credits).toBe(START_CREDITS);
		expect(state.dice).toEqual(roll(1, 2));
		// Other players untouched.
		expect(state.players[1].position).toBe(0);
	});

	it("records the dice on the state for the HUD", () => {
		const state = rollDiceAndMove(createGame(3), roll(4, 6));
		expect(state.dice).toEqual(roll(4, 6));
		expect(active(state).position).toBe(10);
	});

	it("never mutates the input state", () => {
		const before = createGame(2);
		const snapshot = structuredClone(before);
		rollDiceAndMove(before, roll(3, 3));
		expect(before).toEqual(snapshot);
	});

	it("rejects invalid injected rolls", () => {
		const state = createGame(2);
		expect(() => rollDiceAndMove(state, roll(0, 3))).toThrow();
		expect(() => rollDiceAndMove(state, roll(7, 1))).toThrow();
		expect(() => rollDiceAndMove(state, roll(1.5, 2))).toThrow();
	});

	it("rollDice always produces valid 1–6 pairs", () => {
		for (let i = 0; i < 200; i += 1) {
			const [d1, d2] = rollDice();
			expect(d1).toBeGreaterThanOrEqual(1);
			expect(d1).toBeLessThanOrEqual(6);
			expect(d2).toBeGreaterThanOrEqual(1);
			expect(d2).toBeLessThanOrEqual(6);
		}
	});

	it("isDoubles detects matching faces", () => {
		expect(isDoubles(roll(3, 3))).toBe(true);
		expect(isDoubles(roll(3, 4))).toBe(false);
	});

	it("doubles on a normal turn grant no extra roll (M1 decision)", () => {
		const state = rollDiceAndMove(createGame(2), roll(1, 1));
		expect(active(state).position).toBe(2);
		// Turn still belongs to player 0 until endTurn; the next roll is player 1's.
		const next = endTurn(state);
		expect(next.currentPlayerIndex).toBe(1);
		expect(rollDiceAndMove(next, roll(1, 1)).players[1].position).toBe(2);
	});
});

describe("wrap-around and Earth grant", () => {
	it("pays +200 when passing Earth (26 → 1)", () => {
		const state = rollDiceAndMove(withPosition(createGame(2), 0, 26), roll(1, 2));
		expect(active(state).position).toBe(1);
		expect(active(state).credits).toBe(START_CREDITS + EARTH_GRANT);
	});

	it("pays +200 when landing exactly on Earth (26 → 0)", () => {
		const state = rollDiceAndMove(withPosition(createGame(2), 0, 26), roll(1, 1));
		expect(active(state).position).toBe(0);
		expect(active(state).credits).toBe(START_CREDITS + EARTH_GRANT);
	});

	it("pays nothing when the move does not cross Earth", () => {
		const state = rollDiceAndMove(withPosition(createGame(2), 0, 20), roll(1, 2));
		expect(active(state).position).toBe(23);
		expect(active(state).credits).toBe(START_CREDITS);
	});

	it("pays at most one grant per move even across a warp", () => {
		// 27 + 10 = 37 → lands 9? No: 37 % 28 = 9 — not a wormhole. Use 27 + [5,5]:
		// 37 % 28 = 9... instead cross Earth AND land on a wormhole: 26 + [6,5] = 37 → 9.
		// 27 + [4,4] = 35 → 7 (Alpha) with Earth crossed: exactly one +200.
		const state = rollDiceAndMove(withPosition(createGame(2), 0, 27), roll(4, 4));
		expect(active(state).position).toBe(21); // warped 7 → 21
		expect(active(state).credits).toBe(START_CREDITS + EARTH_GRANT);
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha (7) warps forward to 21 with no Earth grant", () => {
		const state = rollDiceAndMove(createGame(2), roll(3, 4)); // 0 → 7 → 21
		expect(active(state).position).toBe(21);
		expect(active(state).credits).toBe(START_CREDITS);
	});

	it("Wormhole Alpha from mid-board (5 + 2 → 7 → 21)", () => {
		const state = rollDiceAndMove(withPosition(createGame(2), 0, 5), roll(1, 1));
		expect(active(state).position).toBe(21);
		expect(active(state).credits).toBe(START_CREDITS);
	});

	it("Wormhole Beta (21) warps back to 7 and pays the Earth grant", () => {
		const state = rollDiceAndMove(withPosition(createGame(2), 0, 19), roll(1, 1)); // → 21 → 7
		expect(active(state).position).toBe(7);
		expect(active(state).credits).toBe(START_CREDITS + EARTH_GRANT);
	});

	it("resolves the warp exactly once (no chained warps)", () => {
		// Landing on 7 warps to 21; 21 must not warp again in the same move.
		const state = rollDiceAndMove(createGame(2), roll(3, 4));
		expect(active(state).position).toBe(21);
		// And landing on 21 warps to 7 without warping again.
		const back = rollDiceAndMove(withPosition(createGame(2), 0, 19), roll(1, 1));
		expect(back.players[0].position).toBe(7);
	});

	it("a warp never lands on the Black Hole", () => {
		const destinations = [7, 21].map((wormhole) => (wormhole + 14) % 28);
		expect(destinations).toEqual([21, 7]);
		expect(destinations).not.toContain(14);
	});
});

describe("black hole", () => {
	it("landing on 14 traps the ship (blackHoleTurns = 0)", () => {
		const state = rollDiceAndMove(withPosition(createGame(2), 0, 12), roll(1, 1));
		expect(active(state).position).toBe(14);
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).blackHoleTurns).toBe(0);
	});

	it("a trapped non-doubles roll holds position and counts the turn", () => {
		const trapped = trapPlayer(createGame(2));
		const first = rollDiceAndMove(trapped, roll(1, 2));
		expect(active(first).position).toBe(14);
		expect(active(first).inBlackHole).toBe(true);
		expect(active(first).blackHoleTurns).toBe(1);

		const second = rollDiceAndMove(first, roll(2, 1));
		expect(active(second).blackHoleTurns).toBe(2);
		expect(active(second).position).toBe(14);
	});

	it("auto-pays fuel on the 3rd trapped turn and frees the ship in place", () => {
		let state = trapPlayer(createGame(2));
		state = rollDiceAndMove(state, roll(1, 2)); // turn 1
		state = rollDiceAndMove(state, roll(2, 1)); // turn 2
		expect(active(state).inBlackHole).toBe(true);
		state = rollDiceAndMove(state, roll(3, 2)); // turn 3 → auto-pay
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(active(state).position).toBe(14);
		expect(active(state).credits).toBe(START_CREDITS - BLACK_HOLE_FUEL_COST);
	});

	it("doubles escape frees the ship and moves it from 14", () => {
		const trapped = trapPlayer(createGame(2));
		const state = rollDiceAndMove(trapped, roll(3, 3)); // 14 + 6 → 20
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(active(state).position).toBe(20);
	});

	it("a doubles escape can never re-trap on 14", () => {
		// Doubles escape destinations from 14: 16–26. 18 is the Cosmic Anomaly
		// card space, so stage a benign deck (Eclipse, +60₡) to keep the ring
		// integrity assertions deterministic — the draw must never trap or move
		// the ship back onto 14.
		const trapped: GameState = {
			...trapPlayer(createGame(2)),
			decks: {
				cosmicAnomaly: { drawPile: ["eclipse"], discardPile: [] },
				subspaceTransmission: { drawPile: ["relayBonus"], discardPile: [] },
			},
		};
		for (const [d1, d2] of [
			[1, 1],
			[2, 2],
			[3, 3],
			[4, 4],
			[5, 5],
			[6, 6],
		] as const) {
			const state = rollDiceAndMove(trapped, roll(d1, d2));
			expect(active(state).inBlackHole).toBe(false);
			expect(active(state).position).not.toBe(14);
		}
	});

	it("manual fuel payment frees the ship and costs fuel credits", () => {
		const trapped = trapPlayer(createGame(2));
		const state = payFuelAndRelease(trapped);
		expect(active(state).inBlackHole).toBe(false);
		expect(active(state).blackHoleTurns).toBe(0);
		expect(active(state).position).toBe(14);
		expect(active(state).credits).toBe(START_CREDITS - BLACK_HOLE_FUEL_COST);
		// After paying, the player rolls and moves normally.
		const moved = rollDiceAndMove(state, roll(2, 3));
		expect(active(moved).position).toBe(19);
	});

	it("paying fuel while not trapped throws", () => {
		expect(() => payFuelAndRelease(createGame(2))).toThrow();
	});

	it("a freed player's next trapped landing re-traps from zero", () => {
		let state = trapPlayer(createGame(2));
		state = payFuelAndRelease(state);
		// Move to 12, then roll into 14 again.
		state = withPosition(state, 0, 12);
		state = rollDiceAndMove(state, roll(1, 1));
		expect(active(state).inBlackHole).toBe(true);
		expect(active(state).blackHoleTurns).toBe(0);
	});
});

describe("endTurn rotation", () => {
	it.each([2, 3, 4] as const)("rotates %i players clockwise and counts turns", (count) => {
		let state = createGame(count);
		const seen: number[] = [];
		for (let i = 0; i < count * 2; i += 1) {
			seen.push(state.currentPlayerIndex);
			state = endTurn(state);
		}
		expect(seen).toEqual(Array.from({ length: count * 2 }, (_, i) => i % count));
		expect(state.turnCount).toBe(count * 2);
	});

	it("keeps the dice of the last roll across the turn boundary", () => {
		const state = endTurn(rollDiceAndMove(createGame(2), roll(5, 6)));
		expect(state.dice).toEqual(roll(5, 6));
	});
});

describe("long-run loop integrity", () => {
	it("loops the full ring deterministically with repeated rolls", () => {
		// Stage deterministic decks: every lap visits the single card space (4)
		// and draws Eclipse (+60₡), so grants AND card income stay predictable.
		let state: GameState = {
			...createGame(2),
			decks: {
				cosmicAnomaly: { drawPile: ["eclipse"], discardPile: [] },
				subspaceTransmission: { drawPile: ["relayBonus"], discardPile: [] },
			},
		};
		// [1,3] = 4 pips from 0 never lands on 7/14/21 (4k mod 28 skips them).
		for (let i = 0; i < 7; i += 1) {
			state = rollDiceAndMove(state, roll(1, 3));
		}
		expect(active(state).position).toBe(0);
		expect(active(state).credits).toBe(START_CREDITS + EARTH_GRANT + 60);
		for (let i = 0; i < 7; i += 1) {
			state = rollDiceAndMove(state, roll(1, 3));
		}
		expect(active(state).position).toBe(0);
		expect(active(state).credits).toBe(START_CREDITS + 2 * (EARTH_GRANT + 60));
		expect(BOARD[active(state).position]).toBeDefined();
	});
});

describe("settleTurn — the shared settlement sequence (M4)", () => {
	it("surfaces a buy decision for an unowned landing without mutating state", () => {
		const state = withPosition(createGame(2), 0, 1); // Mercury, unowned
		const settled = settleTurn(state);
		expect(settled.decision?.kind).toBe("buy");
		expect(settled.state).toBe(state);
		expect(settled.rentPaid).toBe(false);
	});

	it("pays rent automatically on an enemy landing", () => {
		const state = withPosition({ ...createGame(2), owners: { 5: 1 } }, 0, 5); // Mars owned by P1
		const settled = settleTurn(state);
		expect(settled.decision).toBeNull();
		expect(settled.rentPaid).toBe(true);
		expect(settled.state.liquidation).toBeNull();
		// Mars base rent is 14₡ (no full pair) — paid P0 → P1.
		expect(active(settled.state).credits).toBe(START_CREDITS - 14);
		expect(settled.state.players[1].credits).toBe(START_CREDITS + 14);
	});

	it("opens liquidation when rent is unpayable and surfaces no decision", () => {
		const state = withPosition(
			{ ...createGame(2), owners: { 26: 1, 27: 1 }, upgrades: { 27: 4 } },
			0,
			27,
		);
		const settled = settleTurn(state);
		expect(settled.rentPaid).toBe(true);
		expect(settled.decision).toBeNull();
		// The Moon at Starbase with the full pair: 70 × 20 × 2 = 2800₡ > 1500.
		expect(settled.state.liquidation?.owed).toBe(2800);
		expect(settled.state.liquidation?.creditorId).toBe(1);
	});

	it("lets an open debt win over any landing decision", () => {
		const state: GameState = {
			...withPosition(createGame(2), 0, 1),
			liquidation: { owed: 50, creditorId: null, source: "fuel" },
		};
		const settled = settleTurn(state);
		expect(settled.state).toBe(state);
		expect(settled.decision).toBeNull();
		expect(settled.rentPaid).toBe(false);
	});

	it("surfaces an upgrade decision on an own-property landing", () => {
		const state = withPosition({ ...createGame(2), owners: { 1: 0 } }, 0, 1);
		const settled = settleTurn(state);
		expect(settled.decision?.kind).toBe("upgrade");
		expect(settled.rentPaid).toBe(false);
	});

	it("returns no decision for special spaces", () => {
		const state = withPosition(createGame(2), 0, 0); // Earth
		const settled = settleTurn(state);
		expect(settled.decision).toBeNull();
		expect(settled.rentPaid).toBe(false);
		expect(settled.state).toBe(state);
	});
});

describe("rng threading — deterministic dice and card reshuffles (M4)", () => {
	it("rolls dice from the injected rng when no roll is injected", () => {
		const faces = [0.5, 0.25]; // floor(0.5·6)=3 → 4; floor(0.25·6)=1 → 2
		const state = rollDiceAndMove(createGame(2), undefined, () => faces.shift() ?? 0);
		expect(state.dice).toEqual([4, 2]);
	});

	it("reshuffles the discard pile with the injected rng", () => {
		const staged = (base: GameState): GameState => ({
			...base,
			decks: {
				cosmicAnomaly: { drawPile: [], discardPile: ["darkMatterCache", "eclipse"] },
				subspaceTransmission: { drawPile: ["relayBonus"], discardPile: [] },
			},
		});
		// [1,3] = 4 pips from 0 lands on space 4 (Cosmic Anomaly). An rng pinned
		// near 0 swaps the pair (Fisher–Yates); near 1 keeps it.
		const low = rollDiceAndMove(staged(createGame(2)), roll(1, 3), () => 0);
		expect(low.lastRoll?.drawn?.cardId).toBe("eclipse");
		const high = rollDiceAndMove(staged(createGame(2)), roll(1, 3), () => 0.999);
		expect(high.lastRoll?.drawn?.cardId).toBe("darkMatterCache");
	});
});
