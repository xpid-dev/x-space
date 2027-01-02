/**
 * M3 unit tests — the three optional Fast-Pace Modifiers: Quick Start
 * dealing, the 20-round Turn Limit net-worth decision, and Hostile
 * Takeover offers/acceptance/decline. All rng is injected.
 */
import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { acceptTakeover, declineTakeover, pendingAction, resolveLanding } from "./economy";
import { createGame, endTurn } from "./game";
import { evaluateTurnLimit, netWorth, TURN_LIMIT_ROUNDS } from "./modifiers";
import type { GameState } from "./types";

/** Deterministic rng streams (LCG) for dealing tests. */
function lcg(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function withModifiers(state: GameState, mods: Partial<GameState["modifiers"]>): GameState {
	return { ...state, modifiers: { ...state.modifiers, ...mods } };
}

function atPos(state: GameState, pos: number): GameState {
	return {
		...state,
		players: state.players.map((p, i) => (i === 0 ? { ...p, pos } : { ...p })),
	};
}

function claim(state: GameState, tile: number, ownerId: number, outposts = 0): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[tile]: { ownerId, outposts, starbase: false, mortgaged: false },
		},
	};
}

describe("Quick Start modifier", () => {
	it("deals 2 distinct unowned properties per player, deterministically", () => {
		const a = createGame(3, { modifiers: { quickStart: true }, rng: lcg(7) });
		const b = createGame(3, { modifiers: { quickStart: true }, rng: lcg(7) });
		expect(a.ownership).toEqual(b.ownership);
		const tiles = Object.keys(a.ownership).map(Number);
		expect(tiles).toHaveLength(6); // 3 players × 2 deals.
		expect(new Set(tiles).size).toBe(6);
		for (const tile of tiles) {
			expect(getSpace(tile).kind).toBe("property");
			const holding = a.ownership[tile];
			expect(holding?.outposts).toBe(0);
		}
		for (const player of a.players) {
			const owned = Object.values(a.ownership).filter((h) => h.ownerId === player.id);
			expect(owned).toHaveLength(2);
		}
		expect(a.log.join(" ")).toContain("Quick Start");
	});

	it("stays off by default and requires an rng when enabled", () => {
		expect(createGame(2).ownership).toEqual({});
		expect(createGame(2).modifiers.quickStart).toBe(false);
		expect(() => createGame(2, { modifiers: { quickStart: true } })).toThrow();
	});
});

describe("Turn Limit modifier", () => {
	/** Seat 1 ends the turn so the handoff wraps and the round would bump. */
	function limitGame(round: number, richSeat = 1): GameState {
		const base = withModifiers(createGame(2), { turnLimit: true });
		return {
			...base,
			round,
			currentPlayerIndex: 1,
			players: base.players.map((p, i) => (i === richSeat ? { ...p, credits: 3000 } : { ...p })),
		};
	}

	it("ends the match on net worth when round 20 completes", () => {
		const next = endTurn(limitGame(TURN_LIMIT_ROUNDS));
		expect(next.phase).toBe("gameOver");
		expect(next.winnerId).toBe(1);
		expect(next.victoryReason).toBe("turnLimit");
		expect(next.round).toBe(TURN_LIMIT_ROUNDS); // never exceeds the limit.
	});

	it("does not fire before the limit round completes", () => {
		const next = endTurn(limitGame(TURN_LIMIT_ROUNDS - 1, 0));
		expect(next.phase).toBe("rolling");
		expect(next.round).toBe(TURN_LIMIT_ROUNDS);
	});

	it("counts sectors and structure sell-back, excluding mortgaged tiles", () => {
		const base = withModifiers(createGame(2), { turnLimit: true });
		const withHoldings: GameState = {
			...base,
			ownership: {
				2: { ownerId: 0, outposts: 1, starbase: false, mortgaged: false }, // Venus 60 + 8
				3: { ownerId: 1, outposts: 0, starbase: false, mortgaged: true }, // mortgaged: 0
			},
		};
		expect(netWorth(withHoldings, 0)).toBe(1500 + 60 + 8);
		expect(netWorth(withHoldings, 1)).toBe(1500);
	});

	it("breaks net-worth ties in seat order", () => {
		// Dead even at 1500 each: seat 1 hands off, seat 0 takes the decision.
		const base = withModifiers(createGame(2), { turnLimit: true });
		const next = endTurn({ ...base, round: TURN_LIMIT_ROUNDS, currentPlayerIndex: 1 });
		expect(next.phase).toBe("gameOver");
		expect(next.winnerId).toBe(0);
	});

	it("defers to last-man-standing when only one commander remains active", () => {
		const base = withModifiers(createGame(2), { turnLimit: true });
		const oneLeft: GameState = {
			...base,
			round: TURN_LIMIT_ROUNDS,
			players: base.players.map((p, i) => (i === 1 ? { ...p, bankrupt: true } : { ...p })),
		};
		// The net-worth decision never fires; elimination victory owns this path.
		expect(evaluateTurnLimit(oneLeft)).toBeNull();
	});
});

describe("Hostile Takeover modifier", () => {
	const VENUS_PRICE = 60;
	const TAKEOVER_COST = VENUS_PRICE * 2;

	function takeoverState(): GameState {
		return atPos(claim(withModifiers(createGame(2), { hostileTakeover: true }), 2, 1), 2);
	}

	it("offers the takeover on a rival's un-upgraded, affordable property", () => {
		const state = takeoverState();
		const landed = resolveLanding({ ...state, phase: "rolling" });
		expect(landed.state.phase).toBe("awaitingLandingAction");
		expect(pendingAction(landed.state)).toEqual({ kind: "takeover", tile: 2 });
	});

	it("never offers when the modifier is off, structures exist, or it is unaffordable", () => {
		// Modifier off: the rival sector simply charges rent.
		const off = atPos(claim(createGame(2), 2, 1), 2);
		const offRent = resolveLanding({ ...off, phase: "rolling" });
		expect(offRent.state.phase).toBe("rolling");
		expect(offRent.state.players[0]?.credits).toBe(1490);
		expect(pendingAction(offRent.state)).toEqual({ kind: "none" });
		// Structures on the rival sector: rent at the outpost tier, no takeover.
		const built = atPos(claim(withModifiers(createGame(2), { hostileTakeover: true }), 2, 1, 1), 2);
		const builtRent = resolveLanding({ ...built, phase: "rolling" });
		expect(builtRent.state.players[0]?.credits).toBe(1470); // Venus outpost-1 rent 30.
		expect(pendingAction(builtRent.state)).toEqual({ kind: "none" });
		// Unaffordable takeover is never offered — rent still applies (never
		// forced into liquidation by the offer itself).
		const poor: GameState = {
			...withModifiers(createGame(2), { hostileTakeover: true }),
			players: createGame(2).players.map((p, i) =>
				i === 0 ? { ...p, credits: TAKEOVER_COST - 1 } : { ...p },
			),
			ownership: { 2: { ownerId: 1, outposts: 0, starbase: false, mortgaged: false } },
		};
		const rent = resolveLanding({ ...atPos(poor, 2), phase: "rolling" });
		expect(rent.state.phase).toBe("rolling");
		expect(rent.state.players[0]?.credits).toBe(TAKEOVER_COST - 1 - 10); // base rent 10.
		expect(rent.state.players[1]?.credits).toBe(1510);
	});

	it("ACCEPT transfers the sector for 2× base price paid to the owner", () => {
		const landed = resolveLanding({ ...takeoverState(), phase: "rolling" });
		const accepted = acceptTakeover(landed.state);
		expect(accepted.state.phase).toBe("rolling");
		expect(accepted.state.ownership[2]?.ownerId).toBe(0);
		expect(accepted.state.ownership[2]?.outposts).toBe(0);
		expect(accepted.state.players[0]?.credits).toBe(1500 - TAKEOVER_COST);
		expect(accepted.state.players[1]?.credits).toBe(1500 + TAKEOVER_COST);
		expect(accepted.events).toContainEqual({
			type: "takeover",
			tile: 2,
			amount: TAKEOVER_COST,
			from: 1,
			to: 0,
		});
	});

	it("DECLINE falls back to normal rent", () => {
		const landed = resolveLanding({ ...takeoverState(), phase: "rolling" });
		const declined = declineTakeover(landed.state);
		expect(declined.state.phase).toBe("rolling");
		expect(declined.state.ownership[2]?.ownerId).toBe(1); // still the rival's.
		expect(declined.state.players[0]?.credits).toBe(1500 - 10); // Venus base rent.
		expect(declined.state.players[1]?.credits).toBe(1510);
	});

	it("never offers on galaxies or own sectors", () => {
		// A rival-owned galaxy charges its scaling rent — takeover is property-only.
		const galaxy = atPos(claim(withModifiers(createGame(2), { hostileTakeover: true }), 3, 1), 3);
		const galaxyRent = resolveLanding({ ...galaxy, phase: "rolling" });
		expect(galaxyRent.state.phase).toBe("rolling");
		expect(galaxyRent.state.players[0]?.credits).toBe(1475); // 1 gate → 25 CR.
		expect(pendingAction(galaxyRent.state)).toEqual({ kind: "none" });
		// Landing on own sector keeps the Upgrade prompt (never a takeover).
		const own = atPos(claim(withModifiers(createGame(2), { hostileTakeover: true }), 2, 0), 2);
		const ownLanded = resolveLanding({ ...own, phase: "rolling" });
		expect(pendingAction(ownLanded.state)).toEqual({ kind: "upgrade", tile: 2 });
	});
});
