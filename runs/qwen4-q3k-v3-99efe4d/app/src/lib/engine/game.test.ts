import { describe, expect, it } from "vitest";
import { acceptTakeover, takeoverOffer } from "./actions";
import { BOARD, getSpace } from "./board";
import { netWorth } from "./economy";
import type { GameEvent } from "./events";
import { createGame, currentPlayer, endTurn, isDoubles, payFuel, rollDiceAndMove } from "./game";
import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_COST,
	type GameState,
	type Player,
	type PlayerCount,
	type Rng,
	STARTING_CREDITS,
} from "./types";

/**
 * Deterministic dice seams.
 *
 * `scriptedRng` forces exact die faces (the engine derives `face = 1 +
 * floor(rng() * 6)`, so returning `(face - 1) / 6 + 1/12` lands mid-bucket and
 * is floating-point safe). Faces cycle if a script is rolled past its length,
 * which keeps filler-roll tests terse. `mulberry32` is a seeded PRNG used to
 * prove the rng is the single nondeterminism source.
 */
function scriptedRng(faces: number[]): Rng {
	let i = 0;
	return () => {
		const face = faces[i++ % faces.length] as number;
		return (face - 1) / 6 + 1 / 12;
	};
}

function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Match state with player 0 parked at a custom position (others at Earth). */
function parked(position: number, playerCount: PlayerCount = 2): GameState {
	const base = createGame(playerCount);
	const players = base.players.map((p) => ({ ...p, position }));
	return { ...base, players };
}

function p0(state: GameState): Player {
	return state.players[0] as Player;
}

describe("createGame", () => {
	it.each([2, 3, 4] as const)("creates %i players docked at Earth", (count) => {
		const state = createGame(count);
		expect(state.players).toHaveLength(count);
		expect(state.currentPlayerIndex).toBe(0);
		expect(state.dice).toBeNull();
		for (const player of state.players) {
			expect(player.position).toBe(EARTH_INDEX);
			expect(player.credits).toBe(STARTING_CREDITS);
			expect(player.inBlackHole).toBe(false);
			expect(player.blackHoleTurns).toBe(0);
		}
	});
});

describe("board invariants", () => {
	it("has exactly 28 spaces with corners at 0/7/14/21", () => {
		expect(BOARD).toHaveLength(BOARD_SIZE);
		const corners = BOARD.map((s, i) => (s.kind === "corner" ? i : -1)).filter((i) => i >= 0);
		expect(corners).toEqual([0, 7, 14, 21]);
		expect(BOARD[0]?.kind === "corner" && BOARD[0].corner).toBe("earth");
		expect(BOARD[BLACK_HOLE_INDEX]?.kind === "corner" && BOARD[BLACK_HOLE_INDEX].corner).toBe(
			"black-hole",
		);
	});

	it("has 16 properties in 8 pairs, 4 galaxies, and 4 card spaces", () => {
		const properties = BOARD.filter((s) => s.kind === "property");
		const galaxies = BOARD.filter((s) => s.kind === "galaxy");
		const cards = BOARD.filter((s) => s.kind === "card");
		expect(properties).toHaveLength(16);
		expect(galaxies).toHaveLength(4);
		expect(cards).toHaveLength(4);
		const groups = new Map<string, number>();
		for (const space of properties) {
			if (space.kind === "property")
				groups.set(space.colorGroup, (groups.get(space.colorGroup) ?? 0) + 1);
		}
		expect(groups.size).toBe(8);
		expect([...groups.values()].every((n) => n === 2)).toBe(true);
	});
});

describe("basic movement", () => {
	it("advances clockwise and records dice without a mid-board payout", () => {
		const state = rollDiceAndMove(createGame(2), scriptedRng([2, 3]));
		expect(state.dice).toEqual([2, 3]);
		expect(p0(state).position).toBe(5);
		expect(p0(state).credits).toBe(STARTING_CREDITS);
	});

	it("moves a plain sum with no landing effect", () => {
		const state = rollDiceAndMove(parked(1), scriptedRng([2, 3]));
		expect(p0(state).position).toBe(6);
		expect(p0(state).credits).toBe(STARTING_CREDITS);
	});

	it("does not mutate the input state", () => {
		const before = parked(1);
		rollDiceAndMove(before, scriptedRng([2, 3]));
		expect(p0(before).position).toBe(1);
		expect(before.dice).toBeNull();
	});

	it("keeps dice faces within 1–6 and sums within 2–12", () => {
		const rng = mulberry32(1234);
		for (let i = 0; i < 200; i++) {
			const state = rollDiceAndMove(createGame(2), rng);
			const dice = state.dice as readonly [number, number];
			expect(dice[0]).toBeGreaterThanOrEqual(1);
			expect(dice[1]).toBeLessThanOrEqual(6);
			expect(dice[0] + dice[1]).toBeGreaterThanOrEqual(2);
			expect(dice[0] + dice[1]).toBeLessThanOrEqual(12);
		}
	});

	it("is fully deterministic for a seeded rng", () => {
		const run = () => {
			// Decks and Quick Start draw from the injected deal rng too — never Math.random.
			let state = createGame(3, { dealRng: mulberry32(7) });
			for (let i = 0; i < 30; i++) {
				state = rollDiceAndMove(state, mulberry32(42 + i));
				state = endTurn(state).state;
			}
			return state;
		};
		expect(run()).toEqual(run());
	});
});

describe("Earth (GO) payouts", () => {
	it("awards the grant when wrapping from 26 to 2", () => {
		const state = rollDiceAndMove(parked(26), scriptedRng([2, 2]));
		expect(p0(state).position).toBe(2);
		expect(p0(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("awards exactly one grant when landing exactly on 0", () => {
		const state = rollDiceAndMove(parked(26), scriptedRng([1, 1]));
		expect(p0(state).position).toBe(EARTH_INDEX);
		expect(p0(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("awards the grant when passing Earth without landing on it", () => {
		const state = rollDiceAndMove(parked(25), scriptedRng([4, 2]));
		expect(p0(state).position).toBe(3);
		expect(p0(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("never pays a grant for a mid-board move", () => {
		const state = rollDiceAndMove(parked(3), scriptedRng([3, 3]));
		expect(p0(state).credits).toBe(STARTING_CREDITS);
	});
});

describe("wormholes", () => {
	it("Wormhole Alpha warps 7 → 21 with no grant", () => {
		const state = rollDiceAndMove(parked(0), scriptedRng([3, 4]));
		expect(p0(state).position).toBe(21);
		expect(p0(state).credits).toBe(STARTING_CREDITS);
	});

	it("Wormhole Beta warps 21 → 7 and awards the grant exactly once", () => {
		// 16 + 5 = 21 (no Earth crossing on the roll), then warp passes Earth.
		const state = rollDiceAndMove(parked(16), scriptedRng([3, 2]));
		expect(p0(state).position).toBe(7);
		expect(p0(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});

	it("warp hops are single: a ship warped onto Wormhole Beta does not warp back", () => {
		// 0 + 7 = 7 → warp to 21. 21 is itself a wormhole, but the warp result
		// is never re-checked, so the ship settles at 21 instead of looping.
		const state = rollDiceAndMove(parked(0), scriptedRng([3, 4]));
		expect(p0(state).position).toBe(21);
		expect(p0(state).credits).toBe(STARTING_CREDITS);
	});

	it("awards the roll's Earth pass once even when the roll lands on Wormhole Alpha", () => {
		// 25 + 10 = 35 → passes Earth (+200) and lands on 7 → warps to 21 (no extra grant).
		const state = rollDiceAndMove(parked(25), scriptedRng([6, 4]));
		expect(p0(state).position).toBe(21);
		expect(p0(state).credits).toBe(STARTING_CREDITS + EARTH_GRANT);
	});
});

describe("Black Hole", () => {
	it("traps a ship landing on 14", () => {
		const state = rollDiceAndMove(parked(6), scriptedRng([4, 4]));
		expect(p0(state).position).toBe(BLACK_HOLE_INDEX);
		expect(p0(state).inBlackHole).toBe(true);
		expect(p0(state).blackHoleTurns).toBe(0);
	});

	it("waits on non-doubles trapped turns 1 and 2 without moving or paying", () => {
		let state = rollDiceAndMove(parked(6), scriptedRng([4, 4]));
		state = rollDiceAndMove(state, scriptedRng([1, 2]));
		expect(p0(state).position).toBe(BLACK_HOLE_INDEX);
		expect(p0(state).blackHoleTurns).toBe(1);
		expect(p0(state).credits).toBe(STARTING_CREDITS);
		state = rollDiceAndMove(state, scriptedRng([2, 5]));
		expect(p0(state).blackHoleTurns).toBe(2);
		expect(p0(state).credits).toBe(STARTING_CREDITS);
	});

	it("auto-pays fuel and moves on trapped turn 3", () => {
		let state = rollDiceAndMove(parked(6), scriptedRng([4, 4]));
		state = rollDiceAndMove(state, scriptedRng([1, 2]));
		state = rollDiceAndMove(state, scriptedRng([2, 5]));
		state = rollDiceAndMove(state, scriptedRng([1, 2]));
		expect(p0(state).inBlackHole).toBe(false);
		expect(p0(state).blackHoleTurns).toBe(0);
		expect(p0(state).credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(p0(state).position).toBe(BLACK_HOLE_INDEX + 3);
	});

	it("owes the bank fuel it cannot afford and stays trapped (Milestone 2)", () => {
		const base = parked(6);
		const poor: GameState = {
			...base,
			players: base.players.map((p) => ({ ...p, credits: 20 })),
		};
		let state = rollDiceAndMove(poor, scriptedRng([4, 4]));
		state = rollDiceAndMove(state, scriptedRng([1, 2]));
		state = rollDiceAndMove(state, scriptedRng([2, 5]));
		state = rollDiceAndMove(state, scriptedRng([1, 2]));
		// Trapped turn 3 with 20 CR < 50 CR fuel: a bank debt is recorded and the
		// ship stays put until the debt is settled or the player goes bankrupt.
		expect(p0(state).credits).toBe(20);
		expect(p0(state).inBlackHole).toBe(true);
		expect(p0(state).position).toBe(BLACK_HOLE_INDEX);
		expect(state.debt).toEqual({ amount: FUEL_COST, creditorId: null });
	});

	it("escapes on doubles and moves by the roll, unchanged credits", () => {
		let state = rollDiceAndMove(parked(6), scriptedRng([4, 4]));
		state = rollDiceAndMove(state, scriptedRng([3, 3]));
		expect(p0(state).inBlackHole).toBe(false);
		expect(p0(state).blackHoleTurns).toBe(0);
		expect(p0(state).position).toBe(BLACK_HOLE_INDEX + 6);
		expect(p0(state).credits).toBe(STARTING_CREDITS);
	});

	it("escape moves never re-trap: every doubles sum from 14 lands off the corner", () => {
		for (const face of [1, 2, 3, 4, 5, 6]) {
			let state = rollDiceAndMove(parked(6), scriptedRng([4, 4]));
			state = rollDiceAndMove(state, scriptedRng([face, face]));
			const pos = p0(state).position;
			expect(pos).toBeGreaterThanOrEqual(16);
			expect(pos).toBeLessThanOrEqual(26);
			expect(p0(state).inBlackHole).toBe(false);
		}
	});

	it("payFuel frees the ship in place and allows a normal roll afterwards", () => {
		let state = rollDiceAndMove(parked(6), scriptedRng([4, 4]));
		state = payFuel(state);
		expect(p0(state).inBlackHole).toBe(false);
		expect(p0(state).credits).toBe(STARTING_CREDITS - FUEL_COST);
		expect(p0(state).position).toBe(BLACK_HOLE_INDEX);
		state = rollDiceAndMove(state, scriptedRng([2, 3]));
		expect(p0(state).position).toBe(BLACK_HOLE_INDEX + 5);
		expect(p0(state).credits).toBe(STARTING_CREDITS - FUEL_COST);
	});

	it("payFuel is a no-op for a free ship", () => {
		const state = createGame(2);
		expect(payFuel(state)).toBe(state);
	});

	it("payFuel is a no-op when credits are insufficient", () => {
		const base = rollDiceAndMove(parked(6), scriptedRng([4, 4]));
		const poor: GameState = {
			...base,
			players: base.players.map((p) => ({ ...p, credits: FUEL_COST - 1 })),
		};
		expect(payFuel(poor)).toBe(poor);
	});
});

describe("turn rotation", () => {
	it.each([
		[2, [0, 1, 0]],
		[3, [0, 1, 2, 0]],
		[4, [0, 1, 2, 3, 0]],
	] as const)("rotates %i players through the table", (count, expected) => {
		let state = createGame(count);
		expect(currentPlayer(state).id).toBe(expected[0]);
		for (let i = 1; i < expected.length; i++) {
			state = endTurn(state).state;
			expect(currentPlayer(state).id).toBe(expected[i]);
		}
	});

	it("clears the dice display on endTurn", () => {
		let state = rollDiceAndMove(createGame(2), scriptedRng([2, 3]));
		expect(state.dice).not.toBeNull();
		state = endTurn(state).state;
		expect(state.dice).toBeNull();
		expect(currentPlayer(state).id).toBe(1);
	});

	it("isDoubles recognizes matching faces only", () => {
		expect(isDoubles([3, 3])).toBe(true);
		expect(isDoubles([3, 4])).toBe(false);
		expect(isDoubles(null)).toBe(false);
	});
});

describe("createGame options (Milestone 3)", () => {
	it("applies custom names, ships, and modifiers; blanks fall back to defaults", () => {
		const state = createGame(2, {
			names: ["Nova", "   "],
			ships: [{ color: "#c084fc", icon: "ghost" }],
			modifiers: { turnLimit: true },
		});
		expect(state.players[0]?.name).toBe("Nova");
		expect(state.players[1]?.name).toBe("Player 2");
		expect(state.players[0]?.ship).toEqual({ color: "#c084fc", icon: "ghost" });
		expect(state.players[1]?.ship.icon).toBe("rocket");
		expect(state.modifiers).toEqual({
			quickStart: false,
			turnLimit: true,
			hostileTakeover: false,
		});
		expect(state.round).toBe(1);
		expect(state.victoryBy).toBeNull();
	});

	it("defaults every modifier OFF and ships at Earth with starting credits", () => {
		const state = createGame(3);
		expect(state.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(state.decks.anomaly.drawPile.length).toBeGreaterThanOrEqual(12);
		expect(state.decks.transmission.drawPile.length).toBeGreaterThanOrEqual(12);
	});
});

describe("Quick Start modifier", () => {
	it("deals exactly 2 unique unowned properties per player", () => {
		const state = createGame(3, {
			modifiers: { quickStart: true },
			dealRng: mulberry32(5),
		});
		const owned = Object.entries(state.ownership);
		expect(owned).toHaveLength(6);
		expect(new Set(owned.map(([k]) => Number(k))).size).toBe(6);
		for (const [key, record] of owned) {
			expect(getSpace(Number(key)).kind).toBe("property");
			expect(record.upgrades).toBe(0);
			expect(record.mortgaged).toBe(false);
		}
		for (const p of state.players) {
			expect(owned.filter(([, r]) => r.ownerId === p.id)).toHaveLength(2);
		}
	});

	it("is deterministic for a seeded deal rng", () => {
		const run = () => createGame(2, { modifiers: { quickStart: true }, dealRng: mulberry32(9) });
		expect(run()).toEqual(run());
	});

	it("does nothing when off", () => {
		expect(createGame(2).ownership).toEqual({});
	});
});

describe("rounds & Turn Limit modifier", () => {
	it("increments the round when the turn order wraps", () => {
		let state = createGame(2);
		state = endTurn(state).state; // 0 → 1 (no wrap)
		expect(state.round).toBe(1);
		state = endTurn(state).state; // 1 → 0 (wrap)
		expect(state.round).toBe(2);
	});

	it("ends the match after 20 rounds; highest net worth wins", () => {
		const base = createGame(2, { modifiers: { turnLimit: true } });
		let state: GameState = {
			...base,
			players: base.players.map((p) => ({ ...p, credits: p.id === 0 ? 2000 : 100 })),
		};
		const events: GameEvent[] = [];
		for (let i = 0; i < 40; i++) {
			const result = endTurn(state);
			events.push(...result.events);
			state = result.state;
		}
		expect(state.phase).toBe("victory");
		expect(state.winnerId).toBe(0);
		expect(state.victoryBy).toBe("round-limit");
		expect(state.round).toBe(21);
		expect(events.some((e) => e.kind === "round-limit")).toBe(true);
		expect(events.some((e) => e.kind === "victory" && e.winnerId === 0)).toBe(true);
	});

	it("ties go to the lowest player id", () => {
		let state = createGame(2, { modifiers: { turnLimit: true } });
		for (let i = 0; i < 40; i++) state = endTurn(state).state;
		expect(state.winnerId).toBe(0);
		expect(state.victoryBy).toBe("round-limit");
	});

	it("never ends early when the modifier is off", () => {
		let state = createGame(2);
		for (let i = 0; i < 40; i++) state = endTurn(state).state;
		expect(state.phase).toBe("playing");
		expect(state.round).toBe(21);
	});

	it("wraps the round past skipped bankrupt players", () => {
		const base = createGame(3);
		const state: GameState = {
			...base,
			players: base.players.map((p) => (p.id === 1 ? { ...p, bankrupt: true } : p)),
			currentPlayerIndex: 2,
		};
		const next = endTurn(state).state;
		expect(next.currentPlayerIndex).toBe(0);
		expect(next.round).toBe(2);
	});
});

describe("netWorth (Turn Limit metric)", () => {
	it("counts credits, unmortgaged prices, and upgrade resale values", () => {
		const ownership = {
			1: { ownerId: 0, upgrades: 1 as const, mortgaged: false }, // Mercury 60 + 15 resale
			2: { ownerId: 0, upgrades: 0 as const, mortgaged: true }, // mortgaged → 0
			3: { ownerId: 1, upgrades: 0 as const, mortgaged: false }, // galaxy 200
		};
		expect(netWorth(ownership, 0, 500)).toBe(500 + 60 + 15);
		expect(netWorth(ownership, 1, 100)).toBe(100 + 200);
	});

	it("a Starbase resells as four tiers", () => {
		const ownership = { 27: { ownerId: 0, upgrades: "starbase" as const, mortgaged: false } };
		// The Moon 400 + 4 × (400/2/2) = 400 + 400.
		expect(netWorth(ownership, 0, 0)).toBe(800);
	});
});

describe("Hostile Takeover modifier", () => {
	/** P0 on Mars (5), P1 owns it (100, CR unbuilt, unmortgaged), modifier on. */
	function takeoverState(): GameState {
		const base = createGame(2, { modifiers: { hostileTakeover: true } });
		return {
			...base,
			players: base.players.map((p, i) => ({ ...p, position: i === 0 ? 5 : 0 })),
			ownership: { 5: { ownerId: 1, upgrades: 0, mortgaged: false } },
		};
	}

	it("offers a 2× buyout on an opponent's un-upgraded planet", () => {
		expect(takeoverOffer(takeoverState())).toEqual({
			spaceIndex: 5,
			price: 200,
			ownerId: 1,
		});
	});

	it("never offers when off, own, upgraded, mortgaged, a galaxy, or unaffordable", () => {
		const on = takeoverState();
		const off: GameState = {
			...on,
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		};
		expect(takeoverOffer(off)).toBeNull();
		expect(
			takeoverOffer({ ...on, ownership: { 5: { ownerId: 0, upgrades: 0, mortgaged: false } } }),
		).toBeNull();
		expect(
			takeoverOffer({ ...on, ownership: { 5: { ownerId: 1, upgrades: 1, mortgaged: false } } }),
		).toBeNull();
		expect(
			takeoverOffer({ ...on, ownership: { 5: { ownerId: 1, upgrades: 0, mortgaged: true } } }),
		).toBeNull();
		const galaxy: GameState = {
			...on,
			players: on.players.map((p) => ({ ...p, position: 3 })),
			ownership: { 3: { ownerId: 1, upgrades: 0, mortgaged: false } },
		};
		expect(takeoverOffer(galaxy)).toBeNull();
		const poor: GameState = {
			...on,
			players: on.players.map((p) => ({ ...p, credits: 199 })),
		};
		expect(takeoverOffer(poor)).toBeNull();
	});

	it("accepting transfers the planet and pays 2× price to the owner", () => {
		const result = acceptTakeover(takeoverState());
		expect(result.state.ownership[5]).toEqual({ ownerId: 0, upgrades: 0, mortgaged: false });
		expect(result.state.players[0]?.credits).toBe(STARTING_CREDITS - 200);
		expect(result.state.players[1]?.credits).toBe(STARTING_CREDITS + 200);
		expect(result.events).toEqual([
			{ kind: "takeover", playerId: 0, ownerId: 1, spaceIndex: 5, price: 200 },
		]);
	});

	it("acceptTakeover is a no-op without an offer", () => {
		const state = createGame(2);
		expect(acceptTakeover(state).events).toHaveLength(0);
		expect(acceptTakeover(state).state).toBe(state);
	});
});
