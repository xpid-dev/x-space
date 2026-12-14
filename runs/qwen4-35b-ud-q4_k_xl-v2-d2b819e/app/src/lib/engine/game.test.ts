/**
 * Deterministic engine tests: every roll injects exact dice values, so no
 * suite ever depends on wall-clock time, Math.random, or flaky sequences.
 */
import { describe, expect, it } from "vitest";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	START_CREDITS,
	sideOf,
	spaceAt,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	wrap,
} from "./board";
import {
	activePlayer,
	createGame,
	debugPlacePlayer,
	endTurn,
	payBlackHoleFuel,
	resolveBuy,
	resolveCard,
	rollDiceAndMove,
	spaceNameAt,
} from "./game";
import type { GameState } from "./types";

/** Roll with injected dice — the only sanctioned way to drive the engine here. */
const roll = (state: GameState, a: number, b: number): GameState =>
	rollDiceAndMove(state, { dice: [a, b] });

/**
 * Milestone 2/3 flow helper: landings on unowned territory open a Buy prompt
 * and card spaces open a card prompt (Milestone 3). These movement-focused
 * fixtures never buy and never build, so we pass purchases and acknowledge
 * cards until the turn is clean — keeping the classic roll → end-turn loop
 * honest. Card-driven moves can chain into a purchase, hence the loop.
 */
const settle = (state: GameState): GameState => {
	let next = state;
	for (let guard = 0; next.pending && guard < 8; guard += 1) {
		if (next.pending.kind === "card") next = resolveCard(next);
		else if (next.pending.kind === "buy") next = resolveBuy(next, "pass");
		else break; // upgrade/liquidate/takeover: not expected in these fixtures
	}
	return next;
};

/** Trap player 0 (Nova) on the Black Hole; returns with her turn settled. */
const trapPlayer0 = (): GameState => {
	const placed = debugPlacePlayer(createGame(2, { seed: 7 }), 0, 12);
	const trapped = roll(placed, 1, 1); // 12 + 2 = 14 → captured
	expect(trapped.players[0]!.inBlackHole).toBe(true);
	return trapped; // phase "end-turn", Nova still current
};

/**
 * Between two of Nova's trapped rolls: she hands off, Vega drifts +2 spaces
 * harmlessly (0 → 2 → 4 → 6, never a special space), and play returns to Nova.
 */
const vegaBetween = (state: GameState): GameState => endTurn(settle(roll(endTurn(state), 1, 1)));

describe("board data (28 spaces, 8×8 perimeter)", () => {
	it("has exactly 28 uniquely-indexed spaces", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		const indices = BOARD.map((space) => space.index);
		expect(new Set(indices).size).toBe(BOARD_SIZE);
		indices.forEach((index, i) => {
			expect(index).toBe(i);
		});
	});

	it("places every space on the perimeter grid", () => {
		for (const space of BOARD) {
			const onEdge = space.row === 0 || space.row === 7 || space.col === 0 || space.col === 7;
			expect(onEdge, `space ${space.index} off perimeter`).toBe(true);
			expect(space.row).toBeGreaterThanOrEqual(0);
			expect(space.row).toBeLessThanOrEqual(7);
			expect(space.col).toBeGreaterThanOrEqual(0);
			expect(space.col).toBeLessThanOrEqual(7);
		}
	});

	it("anchors the corners: Earth bottom-right, Alpha bottom-left, Black Hole top-left, Beta top-right", () => {
		expect(BOARD[0]).toMatchObject({ row: 7, col: 7, name: "Earth", kind: "earth" });
		expect(BOARD[WORMHOLE_ALPHA_INDEX]).toMatchObject({ row: 7, col: 0, name: "Wormhole Alpha" });
		expect(BOARD[BLACK_HOLE_INDEX]).toMatchObject({ row: 0, col: 0, name: "Black Hole" });
		expect(BOARD[WORMHOLE_BETA_INDEX]).toMatchObject({ row: 0, col: 7, name: "Wormhole Beta" });
		expect(BOARD[27]).toMatchObject({ name: "The Moon", kind: "property", group: "home-orbit" });
	});

	it("holds 16 properties across 8 pairs, 4 galaxies and 4 card spaces", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		const cards = BOARD.filter((s) => s.kind === "card");
		expect(properties).toHaveLength(16);
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);

		const groups = new Map<string, number>();
		for (const space of properties) {
			if (space.kind !== "property") continue;
			groups.set(space.group, (groups.get(space.group) ?? 0) + 1);
			expect(space.price).toBeGreaterThan(0);
			expect(space.rentTiers).toHaveLength(5);
			expect(space.rentTiers[0]!).toBeLessThan(space.rentTiers[4]!);
		}
		expect(groups.size).toBe(8);
		for (const count of groups.values()) expect(count).toBe(2);

		const decks = cards.map((space) => (space.kind === "card" ? space.deck : null));
		expect(decks.filter((d) => d === "cosmic-anomaly")).toHaveLength(2);
		expect(decks.filter((d) => d === "subspace-transmission")).toHaveLength(2);
	});

	it("wraps indices and reports tile sides", () => {
		expect(wrap(28)).toBe(0);
		expect(wrap(-1)).toBe(27);
		expect(spaceAt(30).index).toBe(2);
		expect(sideOf(BOARD[0]!)).toBe("corner");
		expect(sideOf(BOARD[1]!)).toBe("bottom");
		expect(sideOf(BOARD[8]!)).toBe("left");
		expect(sideOf(BOARD[15]!)).toBe("top");
		expect(sideOf(BOARD[22]!)).toBe("right");
		expect(spaceNameAt(27)).toBe("The Moon");
	});
});

describe("createGame", () => {
	it.each([2, 3, 4])("starts %i players docked at Earth with starting credits", (count) => {
		const state = createGame(count, { seed: 42 });
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.phase).toBe("roll");
		expect(state.turn).toBe(1);
		expect(state.lastRoll).toBeNull();
		expect(state.lastMove).toBeNull();
		for (const player of state.players) {
			expect(player.position).toBe(EARTH_INDEX);
			expect(player.credits).toBe(START_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
		expect(state.log).toHaveLength(1);
		expect(state.log[0]!.kind).toBe("system");
	});

	it.each([0, 1, 5, 2.5])("rejects invalid player counts (%s)", (count) => {
		expect(() => createGame(count)).toThrowError(/playerCount must be 2, 3 or 4/);
	});

	it("is fully deterministic for a given seed", () => {
		// PRNG dice (no injection) so the seed actually drives the outcome.
		const play = (seed: number) => {
			let s = createGame(3, { seed });
			for (let i = 0; i < 12; i += 1) {
				s = endTurn(settle(rollDiceAndMove(s)));
			}
			return s;
		};
		expect(play(123)).toEqual(play(123));
		expect(JSON.stringify(play(123).players)).not.toEqual(JSON.stringify(play(456).players));
	});

	it("rejects injected dice outside 1–6", () => {
		const state = createGame(2, { seed: 1 });
		expect(() => roll(state, 0, 3)).toThrowError(/Invalid dice value/);
		expect(() => roll(state, 7, 2)).toThrowError(/Invalid dice value/);
		expect(() => rollDiceAndMove(state, { dice: [1.5, 2] })).toThrowError(/Invalid dice value/);
	});
});

describe("turn rotation and phase guards", () => {
	it("rotates 2 players and ticks the round on wrap", () => {
		let s = createGame(2, { seed: 1 });
		expect(activePlayer(s).name).toBe("Nova");
		s = endTurn(settle(roll(s, 1, 1)));
		expect(s.currentPlayerIndex).toBe(1);
		expect(s.phase).toBe("roll");
		expect(s.turn).toBe(1);
		s = endTurn(settle(roll(s, 2, 2)));
		expect(s.currentPlayerIndex).toBe(0);
		expect(s.turn).toBe(2);
	});

	it.each([3, 4])("rotates %i players through the full cycle", (count) => {
		let s = createGame(count, { seed: 1 });
		const visited = [s.currentPlayerIndex];
		for (let i = 0; i < count; i += 1) {
			s = endTurn(settle(roll(s, 1, 1)));
			visited.push(s.currentPlayerIndex);
		}
		expect(visited).toEqual([0, 1, 2, ...(count === 4 ? [3] : []), 0]);
		expect(s.turn).toBe(2);
	});

	it("guards illegal transitions", () => {
		const settled = roll(createGame(2, { seed: 1 }), 1, 1); // phase "end-turn"
		expect(() => roll(settled, 1, 1)).toThrowError(/Cannot roll the dice during phase "end-turn"/);
		expect(() => payBlackHoleFuel(settled)).toThrowError(/Cannot pay fuel during phase "end-turn"/);

		const fresh = createGame(2, { seed: 1 });
		expect(() => endTurn(fresh)).toThrowError(/Cannot end the turn during phase "roll"/);
		expect(() => payBlackHoleFuel(fresh)).toThrowError(/not trapped/);
	});
});

describe("movement, wrap-around and Earth payout", () => {
	it("advances clockwise and records a MoveSummary", () => {
		const s = roll(createGame(2, { seed: 1 }), 1, 2);
		const move = s.lastMove!;
		expect(move).toMatchObject({
			from: 0,
			to: 3,
			passedEarth: false,
			trapped: false,
			escaped: null,
		});
		expect(move.path).toEqual([1, 2, 3]);
		expect(move.dice).toEqual({ a: 1, b: 2, total: 3, doubles: false });
		expect(s.players[0]!.position).toBe(3);
		expect(s.phase).toBe("end-turn");
		expect(s.log.some((entry) => entry.message.includes("Nova rolls 1 + 2 = 3"))).toBe(true);
	});

	it("wraps from space 26 → 2 and pays the Earth grant", () => {
		const placed = debugPlacePlayer(createGame(2, { seed: 1 }), 0, 26);
		const s = roll(placed, 2, 2);
		expect(s.players[0]!.position).toBe(2);
		expect(s.lastMove!.path).toEqual([27, 0, 1, 2]);
		expect(s.lastMove!.passedEarth).toBe(true);
		expect(s.players[0]!.credits).toBe(START_CREDITS + EARTH_GRANT);
		expect(
			s.log.some((entry) => entry.kind === "payout" && entry.message.includes("passes Earth")),
		).toBe(true);
	});

	it("pays the grant when landing directly on Earth", () => {
		const placed = debugPlacePlayer(createGame(2, { seed: 1 }), 0, 26);
		const s = roll(placed, 1, 1);
		expect(s.players[0]!.position).toBe(0);
		expect(s.players[0]!.credits).toBe(START_CREDITS + EARTH_GRANT);
		expect(s.log.some((entry) => entry.message.includes("docks at Earth"))).toBe(true);
	});

	it("does not pay a grant when leaving Earth without wrapping", () => {
		const s = roll(createGame(2, { seed: 1 }), 1, 1);
		expect(s.players[0]!.position).toBe(2);
		expect(s.players[0]!.credits).toBe(START_CREDITS);
	});

	it("keeps the last roll visible for the HUD after the turn settles", () => {
		const s = endTurn(roll(createGame(2, { seed: 1 }), 3, 4));
		expect(s.lastRoll).toMatchObject({ total: 7 });
		expect(s.phase).toBe("roll");
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha (7) warps forward 14 spaces to Beta (21) with no Earth grant", () => {
		const placed = debugPlacePlayer(createGame(2, { seed: 1 }), 0, 5);
		const s = roll(placed, 1, 1);
		expect(s.players[0]!.position).toBe(WORMHOLE_BETA_INDEX);
		expect(s.lastMove).toMatchObject({
			from: 5,
			to: WORMHOLE_BETA_INDEX,
			warp: { from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX },
			passedEarth: false,
		});
		expect(s.players[0]!.credits).toBe(START_CREDITS);
		expect(s.log.some((entry) => entry.kind === "warp")).toBe(true);
	});

	it("Wormhole Beta (21) hurls to Alpha (7), passing Earth for the grant — no warp chaining", () => {
		const placed = debugPlacePlayer(createGame(2, { seed: 1 }), 0, 19);
		const s = roll(placed, 1, 1);
		expect(s.players[0]!.position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(s.lastMove).toMatchObject({
			from: 19,
			to: WORMHOLE_ALPHA_INDEX,
			warp: { from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX },
		});
		expect(s.players[0]!.credits).toBe(START_CREDITS + EARTH_GRANT);
	});

	it("pays the Earth grant once when a wrap also lands on Wormhole Alpha", () => {
		// 26 + 9 = 35 → passes Earth, lands on 7, warps on to 21.
		const placed = debugPlacePlayer(createGame(2, { seed: 1 }), 0, 26);
		const s = roll(placed, 4, 5);
		expect(s.players[0]!.position).toBe(WORMHOLE_BETA_INDEX);
		expect(s.lastMove!.passedEarth).toBe(true);
		expect(s.lastMove!.warp).toEqual({ from: WORMHOLE_ALPHA_INDEX, to: WORMHOLE_BETA_INDEX });
		expect(s.players[0]!.credits).toBe(START_CREDITS + EARTH_GRANT);
	});

	it("does not re-trigger a warp when the exit space is itself a wormhole", () => {
		// Landing on 21 via warp exits at 7 — the ship must not warp again.
		const placed = debugPlacePlayer(createGame(2, { seed: 1 }), 0, 19);
		const s = roll(placed, 1, 1);
		expect(s.players[0]!.position).toBe(WORMHOLE_ALPHA_INDEX);
		expect(s.lastMove!.warp).toEqual({ from: WORMHOLE_BETA_INDEX, to: WORMHOLE_ALPHA_INDEX });
	});
});

describe("Black Hole", () => {
	it("captures a ship landing on space 14", () => {
		const placed = debugPlacePlayer(createGame(2, { seed: 1 }), 0, 12);
		const s = roll(placed, 1, 1);
		expect(s.players[0]!.position).toBe(BLACK_HOLE_INDEX);
		expect(s.players[0]!.inBlackHole).toBe(true);
		expect(s.players[0]!.blackHoleTurns).toBe(0);
		expect(s.lastMove!.trapped).toBe(true);
		expect(s.phase).toBe("end-turn");
	});

	it("holds a trapped ship for two non-doubles turns, counting them", () => {
		let s = trapPlayer0();
		s = vegaBetween(s);
		s = roll(s, 1, 2); // Nova strains (1/3)
		expect(s.players[0]!.position).toBe(BLACK_HOLE_INDEX);
		expect(s.players[0]!.blackHoleTurns).toBe(1);
		expect(s.lastMove).toBeNull();
		expect(s.phase).toBe("end-turn");

		s = vegaBetween(s);
		s = roll(s, 2, 3); // Nova strains (2/3)
		expect(s.players[0]!.blackHoleTurns).toBe(2);
		expect(s.players[0]!.position).toBe(BLACK_HOLE_INDEX);
	});

	it("frees a trapped ship on doubles and moves it", () => {
		let s = trapPlayer0();
		s = vegaBetween(s);
		s = roll(s, 3, 3);
		expect(s.players[0]!.inBlackHole).toBe(false);
		expect(s.players[0]!.blackHoleTurns).toBe(0);
		expect(s.players[0]!.position).toBe(20); // 14 + 6
		expect(s.lastMove).toMatchObject({ escaped: "doubles", from: 14, to: 20 });
		expect(s.players[0]!.credits).toBe(START_CREDITS);
	});

	it("auto-burns fuel on the third trapped turn when doubles never come", () => {
		let s = trapPlayer0();
		s = vegaBetween(s);
		s = roll(s, 1, 2); // strain 1/3
		s = vegaBetween(s);
		s = roll(s, 2, 3); // strain 2/3
		s = vegaBetween(s);
		s = roll(s, 1, 2); // third turn → auto-purge
		expect(s.players[0]!.inBlackHole).toBe(false);
		expect(s.players[0]!.blackHoleTurns).toBe(0);
		expect(s.players[0]!.credits).toBe(START_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(s.players[0]!.position).toBe(17); // 14 + 3
		expect(s.lastMove).toMatchObject({ escaped: "auto-fuel", creditsDelta: -BLACK_HOLE_FUEL_COST });
	});

	it("lets a trapped player pay fuel manually before rolling", () => {
		let s = trapPlayer0();
		s = vegaBetween(s); // back around to Nova, still trapped, phase "roll"
		expect(s.phase).toBe("roll");
		s = payBlackHoleFuel(s);
		expect(s.players[0]!.inBlackHole).toBe(false);
		expect(s.players[0]!.credits).toBe(START_CREDITS - BLACK_HOLE_FUEL_COST);
		expect(s.phase).toBe("roll"); // the freed ship may still roll
		s = roll(s, 1, 1);
		expect(s.players[0]!.position).toBe(16); // 14 + 2
		expect(s.phase).toBe("end-turn");
	});

	it("refuses manual fuel payment when not trapped or in the wrong phase", () => {
		const fresh = createGame(2, { seed: 1 });
		expect(() => payBlackHoleFuel(fresh)).toThrowError(/not trapped/);
		const trapped = trapPlayer0(); // phase "end-turn"
		expect(() => payBlackHoleFuel(trapped)).toThrowError(/Cannot pay fuel during phase "end-turn"/);
	});
});

describe("activity log", () => {
	it("grows with play and stays capped", () => {
		let s = createGame(2, { seed: 3 });
		for (let i = 0; i < 40; i += 1) {
			const settled = endTurn(settle(roll(s, 1, 1)));
			s = settled;
		}
		expect(s.log.length).toBeGreaterThan(1);
		expect(s.log.length).toBeLessThanOrEqual(60);
		expect(s.log.at(-1)!.id).toBe(s.logSeq - 1);
	});
});
