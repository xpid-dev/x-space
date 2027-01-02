import { describe, expect, it } from "vitest";
import { BOARD, getSpace } from "./board";
import {
	AUTO_PAY_TURN,
	createGame,
	EARTH_GRANT_CR,
	endTurn,
	FLEET,
	FUEL_COST_CR,
	resolveBlackHole,
	rollDiceAndMove,
	rollTwoDice,
	STARTING_CREDITS_CR,
} from "./game";
import type { GameState, Player } from "./types";

/** Test helper: clone state with one player's position overridden. */
function withPos(state: GameState, playerId: number, pos: number): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, pos } : { ...p })),
	};
}

/** Test helper: clone state marking the player as trapped at the Black Hole. */
function trapped(state: GameState, playerId: number): GameState {
	return {
		...state,
		players: state.players.map((p) =>
			p.id === playerId ? { ...p, pos: 14, inBlackHole: true, blackHoleTurns: 0 } : { ...p },
		),
	};
}

function roll(d1: number, d2: number) {
	return { d1, d2 };
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	return player;
}

describe("board configuration", () => {
	it("defines all 28 ring spaces with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(28);
		expect(getSpace(0).kind).toBe("earth");
		expect(getSpace(7).kind).toBe("wormhole");
		expect(getSpace(14).kind).toBe("blackhole");
		expect(getSpace(21).kind).toBe("wormhole");
		expect(getSpace(27).name).toBe("The Moon");
	});

	it("follows the per-side rhythm: 2 properties → galaxy → card → 2 properties", () => {
		const rhythm: readonly (readonly [number, number])[] = [
			[3, 4],
			[10, 11],
			[17, 18],
			[24, 25],
		];
		for (const [galaxyIdx, cardIdx] of rhythm) {
			expect(getSpace(galaxyIdx).kind).toBe("galaxy");
			expect(getSpace(cardIdx).kind).toBe("card");
		}
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		const cards = BOARD.filter((s) => s.kind === "card");
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);
		expect(cards.filter((s) => s.deck === "anomaly")).toHaveLength(2);
		expect(cards.filter((s) => s.deck === "transmission")).toHaveLength(2);
	});

	it("populates every property with a price and rent tiers (M2 consumption)", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		expect(properties).toHaveLength(16);
		for (const space of properties) {
			expect(space.price).toBeGreaterThan(0);
			expect(space.rentTiers.length).toBeGreaterThanOrEqual(5);
			const base = space.rentTiers[0] ?? 0;
			expect(base).toBeGreaterThan(0);
			// Tiers escalate monotonically toward the starbase crowning tier.
			expect([...space.rentTiers].sort((a, b) => a - b)).toEqual(space.rentTiers);
		}
	});

	it("wraps lookups around the ring", () => {
		expect(getSpace(28).index).toBe(0);
		expect(getSpace(-1).index).toBe(27);
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("initializes %i players at Earth with starting credits", (count) => {
		const game = createGame(count);
		expect(game.players).toHaveLength(count);
		expect(game.currentPlayerIndex).toBe(0);
		expect(game.phase).toBe("rolling");
		expect(game.round).toBe(1);
		for (const player of game.players) {
			expect(player.pos).toBe(0);
			expect(player.credits).toBe(STARTING_CREDITS_CR);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
		expect(game.players.map((p) => p.hull)).toEqual(FLEET.slice(0, count).map((f) => f.hull));
	});

	it.each([1, 5, 0])("rejects invalid player count %i", (count) => {
		expect(() => createGame(count)).toThrow(RangeError);
	});
});

describe("rollTwoDice", () => {
	it("maps an injected roller into deterministic 1–6 faces", () => {
		expect(rollTwoDice(() => 0)).toEqual({ d1: 1, d2: 1 });
		expect(rollTwoDice(() => 0.999)).toEqual({ d1: 6, d2: 6 });
		const seq = [0, 0.5];
		let i = 0;
		expect(rollTwoDice(() => seq[i++] ?? 0)).toEqual({ d1: 1, d2: 4 });
	});
});

describe("turn rotation", () => {
	it("cycles two players and bumps the round on wrap", () => {
		let game = createGame(2);
		expect(activePlayer(game).id).toBe(0);
		game = endTurn(game);
		expect(activePlayer(game).id).toBe(1);
		expect(game.round).toBe(1);
		game = endTurn(game);
		expect(activePlayer(game).id).toBe(0);
		expect(game.round).toBe(2);
	});

	it("cycles three players", () => {
		let game = createGame(3);
		const seen: number[] = [];
		for (let i = 0; i < 6; i += 1) {
			seen.push(activePlayer(game).id);
			game = endTurn(game);
		}
		expect(seen).toEqual([0, 1, 2, 0, 1, 2]);
		expect(game.round).toBe(3);
	});

	it("cycles four players", () => {
		let game = createGame(4);
		const seen: number[] = [];
		for (let i = 0; i < 8; i += 1) {
			seen.push(activePlayer(game).id);
			game = endTurn(game);
		}
		expect(seen).toEqual([0, 1, 2, 3, 0, 1, 2, 3]);
		expect(game.round).toBe(3);
	});

	it("skips bankrupt commanders and still bumps the round on wrap", () => {
		let game = createGame(3);
		game = {
			...game,
			players: game.players.map((p) => (p.id === 1 ? { ...p, bankrupt: true } : p)),
		};
		game = endTurn(game); // 0 → 2, skipping the eliminated seat
		expect(activePlayer(game).id).toBe(2);
		expect(game.round).toBe(1);
		game = endTurn(game); // 2 → 0 wraps the round
		expect(activePlayer(game).id).toBe(0);
		expect(game.round).toBe(2);
	});

	it("rejects endTurn outside the rolling phase", () => {
		const game = trapped(createGame(2), 0);
		const pending = rollDiceAndMove(game, roll(2, 1)).state; // awaitingBlackHoleChoice
		expect(() => endTurn(pending)).toThrow();
	});
});

describe("movement & Earth grant", () => {
	it("advances clockwise without a grant when Earth is not passed", () => {
		const game = createGame(2);
		const { state, events } = rollDiceAndMove(game, roll(2, 3));
		expect(activePlayer(state).pos).toBe(5);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS_CR);
		expect(events.some((e) => e.type === "earthGrant")).toBe(false);
	});

	it("grants +200 CR when wrapping from 26 → 2", () => {
		const game = withPos(createGame(2), 0, 26);
		const { state, events } = rollDiceAndMove(game, roll(3, 1));
		expect(activePlayer(state).pos).toBe(2);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR);
		expect(events).toContainEqual({ type: "earthGrant", amount: EARTH_GRANT_CR, via: "pass" });
	});

	it("grants +200 CR when landing exactly on Earth (26 + 2 → 0)", () => {
		const game = withPos(createGame(2), 0, 26);
		const { state, events } = rollDiceAndMove(game, roll(1, 1));
		expect(activePlayer(state).pos).toBe(0);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR);
		expect(events).toContainEqual({ type: "earthGrant", amount: EARTH_GRANT_CR, via: "land" });
	});

	it("grants only once for a single wrap", () => {
		const game = withPos(createGame(2), 0, 20);
		const { state } = rollDiceAndMove(game, roll(6, 6)); // 20 + 12 = 32 → 4
		expect(activePlayer(state).pos).toBe(4);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR);
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha: landing on 7 warps to 21 with no Earth grant", () => {
		const game = withPos(createGame(2), 0, 3);
		const { state, events } = rollDiceAndMove(game, roll(2, 2)); // 3 + 4 = 7
		expect(activePlayer(state).pos).toBe(21);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS_CR);
		expect(events).toContainEqual({ type: "warp", from: 7, to: 21 });
		expect(events.some((e) => e.type === "earthGrant")).toBe(false);
	});

	it("warp does not chain: arriving at 21 does not re-trigger the Beta warp", () => {
		const game = withPos(createGame(2), 0, 3);
		const { state, events } = rollDiceAndMove(game, roll(2, 2));
		expect(activePlayer(state).pos).toBe(21);
		expect(events.filter((e) => e.type === "warp")).toHaveLength(1);
	});

	it("Wormhole Beta: landing on 21 warps to 7 and collects the Earth grant", () => {
		const game = withPos(createGame(2), 0, 17);
		const { state, events } = rollDiceAndMove(game, roll(2, 2)); // 17 + 4 = 21
		expect(activePlayer(state).pos).toBe(7);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS_CR + EARTH_GRANT_CR);
		expect(events).toContainEqual({ type: "warp", from: 21, to: 7 });
		expect(events).toContainEqual({ type: "earthGrant", amount: EARTH_GRANT_CR, via: "warp" });
	});

	it("warping from 7 across no Earth boundary stays grant-free for Beta too", () => {
		// Land on 7 from below (no wrap), warp to 21: no grant. Symmetry check.
		const game = withPos(createGame(3), 0, 5);
		const { state } = rollDiceAndMove(game, roll(1, 1)); // 5 + 2 = 7 → 21
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.players[0]?.pos).toBe(21);
		expect(state.players[0]?.credits).toBe(STARTING_CREDITS_CR);
	});
});

describe("Black Hole", () => {
	it("captured on landing: trapped with blackHoleTurns = 0", () => {
		const game = withPos(createGame(2), 0, 10);
		const { state, events } = rollDiceAndMove(game, roll(2, 2)); // 10 + 4 = 14
		expect(activePlayer(state).inBlackHole).toBe(true);
		expect(activePlayer(state).blackHoleTurns).toBe(0);
		expect(activePlayer(state).pos).toBe(14);
		expect(events).toContainEqual({ type: "capture", at: 14 });
	});

	it("doubles escape: trapped player rolls doubles to break free and move", () => {
		const game = trapped(createGame(2), 0);
		const { state, events } = rollDiceAndMove(game, roll(3, 3)); // 14 + 6 = 20
		expect(activePlayer(state).inBlackHole).toBe(false);
		expect(activePlayer(state).blackHoleTurns).toBe(0);
		expect(activePlayer(state).pos).toBe(20);
		expect(events).toContainEqual({ type: "escape", mode: "doubles" });
	});

	it("non-doubles trapped roll demands a choice and counts the turn", () => {
		const game = trapped(createGame(2), 0);
		const { state, events } = rollDiceAndMove(game, roll(2, 1));
		expect(state.phase).toBe("awaitingBlackHoleChoice");
		expect(activePlayer(state).blackHoleTurns).toBe(1);
		expect(activePlayer(state).inBlackHole).toBe(true);
		expect(events).toContainEqual({ type: "choiceRequired" });
	});

	it("fuel escape: burning 50 CR frees the ship and moves it by the pending roll", () => {
		const game = trapped(createGame(2), 0);
		const rolled = rollDiceAndMove(game, roll(2, 1)).state; // pending total 3
		const { state, events } = resolveBlackHole(rolled, "fuel");
		expect(activePlayer(state).inBlackHole).toBe(false);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS_CR - FUEL_COST_CR);
		expect(activePlayer(state).pos).toBe(17);
		expect(state.phase).toBe("rolling");
		expect(events).toContainEqual({ type: "escape", mode: "fuel" });
	});

	it("hold escape: staying trapped keeps the ship at 14 and cycles the turn", () => {
		const game = trapped(createGame(2), 0);
		const rolled = rollDiceAndMove(game, roll(2, 1)).state;
		const { state } = resolveBlackHole(rolled, "hold");
		expect(activePlayer(state).pos).toBe(14);
		expect(activePlayer(state).inBlackHole).toBe(true);
		expect(state.phase).toBe("rolling");
		expect(endTurn(state).currentPlayerIndex).toBe(1);
	});

	it("auto-pays fuel on turn 3 without a choice", () => {
		let game = trapped(createGame(2), 0);
		// Turn 1: non-doubles → choice → hold.
		game = rollDiceAndMove(game, roll(2, 1)).state;
		game = resolveBlackHole(game, "hold").state;
		game = endTurn(game);
		game = endTurn(game); // back to player 0
		expect(activePlayer(game).blackHoleTurns).toBe(1);
		// Turn 2: non-doubles → choice → hold.
		game = rollDiceAndMove(game, roll(3, 1)).state;
		game = resolveBlackHole(game, "hold").state;
		game = endTurn(game);
		game = endTurn(game);
		expect(activePlayer(game).blackHoleTurns).toBe(2);
		// Turn 3: non-doubles → forced auto-pay, escape, and move.
		const { state, events } = rollDiceAndMove(game, roll(1, 2)); // total 3 → 17
		expect(activePlayer(state).inBlackHole).toBe(false);
		expect(activePlayer(state).blackHoleTurns).toBe(0);
		expect(activePlayer(state).credits).toBe(STARTING_CREDITS_CR - FUEL_COST_CR);
		expect(activePlayer(state).pos).toBe(17);
		expect(events).toContainEqual({ type: "escape", mode: "auto" });
		expect(state.phase).toBe("rolling");
	});

	it("auto-pay opens liquidation when credits are below the fuel cost", () => {
		let game = trapped(createGame(2), 0);
		game = {
			...game,
			players: game.players.map((p) => (p.id === 0 ? { ...p, credits: 10 } : { ...p })),
		};
		game = rollDiceAndMove(game, roll(2, 1)).state; // turn 1
		game = resolveBlackHole(game, "hold").state;
		game = endTurn(game);
		game = endTurn(game);
		game = rollDiceAndMove(game, roll(3, 1)).state; // turn 2
		game = resolveBlackHole(game, "hold").state;
		game = endTurn(game);
		game = endTurn(game);
		const { state } = rollDiceAndMove(game, roll(1, 2)); // turn 3 → auto-pay
		expect(activePlayer(state).inBlackHole).toBe(false);
		expect(activePlayer(state).pos).toBe(17); // escaped and moved regardless
		// M2: balances never go negative — the fee debt opens liquidation
		// (rewritten from the M1 negative-balance default, per rfc-review #2).
		expect(activePlayer(state).credits).toBe(10);
		expect(state.phase).toBe("awaitingLiquidation");
		expect(state.debt).toBe(FUEL_COST_CR);
		expect(state.creditorId).toBeNull(); // fees have no creditor
		expect(AUTO_PAY_TURN).toBe(3);
	});

	it("resolveBlackHole rejects calls outside a decision", () => {
		expect(() => resolveBlackHole(createGame(2), "fuel")).toThrow();
	});

	it("rollDiceAndMove rejects rolling during an open decision", () => {
		const game = trapped(createGame(2), 0);
		const pending = rollDiceAndMove(game, roll(2, 1)).state;
		expect(() => rollDiceAndMove(pending, roll(1, 1))).toThrow();
	});
});

describe("engine purity", () => {
	it("does not mutate the input state", () => {
		const game = createGame(2);
		const snapshot = JSON.stringify(game);
		rollDiceAndMove(game, roll(2, 3));
		expect(JSON.stringify(game)).toBe(snapshot);
	});

	it("records dispatch-log entries", () => {
		const game = withPos(createGame(2), 0, 3);
		const { state } = rollDiceAndMove(game, roll(2, 2));
		expect(state.log.some((line) => line.includes("warped via Wormhole Alpha"))).toBe(true);
	});
});
