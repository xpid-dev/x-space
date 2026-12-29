import { describe, expect, it } from "vitest";
import { ESCAPE_THRUSTER_ID } from "./card-data";
import { computeRent } from "./economy";
import { createGame, STARTING_CREDITS } from "./game";
import { evaluateTrade, executeTrade, type TradeRejection } from "./trade";
import type { GameState, Ownership, PlayerState, TradeOffer } from "./types";

/**
 * M7 Direct Asset Trading rules: one atomic executeTrade transition (credits,
 * estates with mortgage flags, Escape Thruster card copies), the twelve
 * rejection classes of evaluateTrade (never throws), pair-bonus and net-worth
 * derivation from ownership, and engine purity. Board facts: Mercury(1)/Venus(2)
 * inner-rock pair, Andromeda(3) galaxy 200, Pluto(22) 440 → mortgage 220.
 */

function withPlayer(state: GameState, playerId: string, patch: Partial<PlayerState>): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === playerId ? { ...p, ...patch } : p)),
	};
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: string,
	patch: Partial<Ownership> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[spaceIndex]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

function offer(patch: Partial<TradeOffer> = {}): TradeOffer {
	return {
		fromId: "p1",
		toId: "p2",
		creditsFrom: 0,
		creditsTo: 0,
		spacesFrom: [],
		spacesTo: [],
		thrustersFrom: 0,
		thrustersTo: 0,
		...patch,
	};
}

function credits(state: GameState, playerId: string): number {
	const p = state.players.find((x) => x.id === playerId);
	if (!p) throw new Error(`missing ${playerId}`);
	return p.credits;
}

function thrusters(state: GameState, playerId: string): number {
	const p = state.players.find((x) => x.id === playerId);
	return p ? p.heldCards.filter((c) => c === ESCAPE_THRUSTER_ID).length : 0;
}

describe("executeTrade — atomic transfers", () => {
	it("moves credits, estates, and thrusters in one transition with one event", () => {
		let state = createGame(2);
		state = own(state, 1, "p1"); // Mercury → p1
		state = own(state, 2, "p2"); // Venus → p2
		state = withPlayer(state, "p1", { heldCards: [ESCAPE_THRUSTER_ID, ESCAPE_THRUSTER_ID] });
		const before = JSON.parse(JSON.stringify(state));

		const result = executeTrade(
			state,
			offer({
				creditsFrom: 200,
				creditsTo: 50,
				spacesFrom: [1],
				spacesTo: [2],
				thrustersFrom: 2,
				thrustersTo: 0,
			}),
		);
		expect(result.events).toHaveLength(1);
		expect(result.events[0]?.type).toBe("trade-executed");
		expect(credits(result.state, "p1")).toBe(STARTING_CREDITS + 50 - 200);
		expect(credits(result.state, "p2")).toBe(STARTING_CREDITS - 50 + 200);
		expect(result.state.ownership[1]?.ownerId).toBe("p2");
		expect(result.state.ownership[2]?.ownerId).toBe("p1");
		expect(thrusters(result.state, "p1")).toBe(0);
		expect(thrusters(result.state, "p2")).toBe(2);
		// Purity: the input state is untouched.
		expect(JSON.parse(JSON.stringify(state))).toEqual(before);
	});

	it("the mortgage flag travels with the estate; mortgaged rent stays 0", () => {
		let state = createGame(2);
		state = own(state, 22, "p1", { mortgaged: true }); // Pluto, mortgaged
		const result = executeTrade(state, offer({ spacesFrom: [22], creditsTo: 100 }));
		expect(result.state.ownership[22]).toEqual({
			ownerId: "p2",
			outposts: 0,
			starbase: false,
			mortgaged: true,
		});
		expect(computeRent(result.state, 22)).toBe(0); // mortgaged → no rent
	});

	it("completing a color pair through a trade doubles the pair rent", () => {
		let state = createGame(2);
		state = own(state, 1, "p1"); // Mercury → p1 (Venus held by p2)
		state = own(state, 2, "p2");
		const rentBefore = computeRent(state, 1); // single: tier 6
		const result = executeTrade(state, offer({ creditsFrom: 300, spacesTo: [2] }));
		expect(rentBefore).toBe(6);
		expect(computeRent(result.state, 1)).toBe(12); // pair: tier doubled
	});

	it("a rejected offer throws and never mutates the state", () => {
		const state = createGame(2);
		const snapshot = JSON.parse(JSON.stringify(state));
		expect(() => executeTrade(state, offer())).toThrow(/illegal trade offer/);
		expect(JSON.parse(JSON.stringify(state))).toEqual(snapshot);
	});
});

describe("evaluateTrade — rejection classes", () => {
	const base = createGame(2);

	function rejection(state: GameState, o: TradeOffer): TradeRejection | null {
		return evaluateTrade(state, o);
	}

	it("a plain credit-for-thruster offer between solvent players is legal", () => {
		// p1 (from) holds the thruster and offers it TO p2 (thrustersFrom).
		let state = withPlayer(base, "p1", { heldCards: [ESCAPE_THRUSTER_ID] });
		expect(rejection(state, offer({ creditsFrom: 100, thrustersFrom: 1 }))).toBeNull();
		// Mirror: p2 holds it and offers it to p1 (thrustersTo).
		state = withPlayer(base, "p2", { heldCards: [ESCAPE_THRUSTER_ID] });
		expect(rejection(state, offer({ creditsFrom: 100, thrustersTo: 1 }))).toBeNull();
	});

	it("rejects: game-over, auction-open, debt-open, self-trade, unknown-player, insolvent", () => {
		expect(rejection({ ...base, winnerId: "p1" }, offer({ creditsFrom: 1 }))).toBe("game-over");
		const auction = {
			...base,
			auction: {
				spaceIndex: 1,
				currentBid: 0,
				highBidderId: null,
				order: ["p1", "p2"],
				cursor: 0,
				dropped: [],
			},
		};
		expect(rejection(auction, offer({ creditsFrom: 1 }))).toBe("auction-open");
		expect(
			rejection(
				{ ...base, pendingDebt: { playerId: "p1", creditorId: null, amount: 50 } },
				offer({ creditsFrom: 1 }),
			),
		).toBe("debt-open");
		expect(rejection(base, offer({ fromId: "p1", toId: "p1", creditsFrom: 1 }))).toBe("self-trade");
		expect(rejection(base, offer({ fromId: "p1", toId: "nobody", creditsFrom: 1 }))).toBe(
			"unknown-player",
		);
		const bankrupt = withPlayer(base, "p2", { bankrupt: true });
		expect(rejection(bankrupt, offer({ creditsFrom: 1 }))).toBe("insolvent");
	});

	it("rejects: insufficient credits and thrusters (both directions)", () => {
		expect(rejection(base, offer({ creditsFrom: STARTING_CREDITS + 1 }))).toBe(
			"insufficient-credits",
		);
		expect(rejection(base, offer({ creditsTo: STARTING_CREDITS + 1 }))).toBe(
			"insufficient-credits",
		);
		const poor = withPlayer(base, "p1", { credits: 10 });
		expect(rejection(poor, offer({ creditsFrom: 11 }))).toBe("insufficient-credits");
		// Malformed numerics can never mint value.
		expect(rejection(base, offer({ creditsFrom: -100 }))).toBe("insufficient-credits");
		expect(rejection(base, offer({ creditsTo: 10.5 }))).toBe("insufficient-credits");
		expect(rejection(base, offer({ thrustersFrom: 1 }))).toBe("insufficient-thrusters");
		expect(rejection(base, offer({ thrustersTo: -1 }))).toBe("insufficient-thrusters");
	});

	it("rejects: not-owner for unowned, rival-owned, and non-saleable spaces", () => {
		expect(rejection(base, offer({ spacesFrom: [1] }))).toBe("not-owner"); // unowned
		const rival = own(base, 1, "p2");
		expect(rejection(rival, offer({ spacesFrom: [1] }))).toBe("not-owner"); // rival's
		expect(rejection(base, offer({ spacesFrom: [0] }))).toBe("not-owner"); // Earth corner
	});

	it("rejects: upgraded-space (outposts or starbase) apart from ownership misses", () => {
		const outposts = own(base, 1, "p1", { outposts: 1 });
		expect(rejection(outposts, offer({ spacesFrom: [1] }))).toBe("upgraded-space");
		const starbase = own(base, 1, "p1", { starbase: true });
		expect(rejection(starbase, offer({ spacesFrom: [1] }))).toBe("upgraded-space");
	});

	it("rejects: duplicate-space within a list; cross-list overlap fails ownership first", () => {
		const state = own(base, 1, "p1");
		expect(rejection(state, offer({ spacesFrom: [1, 1], creditsTo: 1 }))).toBe("duplicate-space");
		// The same index in BOTH lists can never pass the ownership sides check
		// (one estate cannot belong to both pilots), so it rejects as not-owner.
		const rival = own(state, 2, "p2");
		expect(rejection(rival, offer({ spacesFrom: [1], spacesTo: [1], creditsTo: 1 }))).toBe(
			"not-owner",
		);
	});

	it("rejects: empty-offer when nothing moves", () => {
		expect(rejection(base, offer())).toBe("empty-offer");
	});

	it("never throws on garbage input", () => {
		const garbage = { fromId: "p1", toId: "p2" } as unknown as TradeOffer;
		expect(() => evaluateTrade(base, garbage)).not.toThrow();
	});
});
