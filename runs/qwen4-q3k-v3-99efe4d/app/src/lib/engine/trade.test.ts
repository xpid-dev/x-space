import { describe, expect, it } from "vitest";
import { computeRent, netWorth, ownsColorPair } from "./economy";
import { createGame } from "./game";
import { executeTrade, validateTrade } from "./trade";
import type { GameState, Player, TradeProposal } from "./types";

/**
 * Milestone 7 — Direct Asset Trading. Validation rejects every illegal term
 * (self-trades, bankrupt pilots, overdrawn credits, upgraded/mortgaged/foreign
 * worlds, thruster overhang, empty offers); execution is one atomic rebuild —
 * ownership, credits both ways, and kept cards — with System Bonus and net
 * worth recalculated for free from the new ownership map.
 */

/** Mars = idx 5 (red-frontier pair with Phobos = idx 6, price 120). */
const MARS = 5;
const PHOBOS = 6;

function base(playerCount: 2 | 3 | 4 = 2): GameState {
	return createGame(playerCount, { dealRng: () => 0.5 });
}

function proposal(overrides: Partial<TradeProposal> = {}): TradeProposal {
	return {
		proposerId: 0,
		recipientId: 1,
		creditsA: 0,
		creditsB: 0,
		spacesA: [],
		spacesB: [],
		thrusters: 0,
		...overrides,
	};
}

/** Gives P0 Mars (un-upgraded, unmortgaged) and optional credits/patches. */
function p0OwnsMars(state: GameState, patch?: Partial<Player>): GameState {
	return {
		...state,
		ownership: { ...state.ownership, [MARS]: { ownerId: 0, upgrades: 0, mortgaged: false } },
		players: state.players.map((p) => (p.id === 0 ? { ...p, ...patch } : p)),
	};
}

describe("trade — validation", () => {
	it("accepts a well-formed credit-for-world swap", () => {
		const state = p0OwnsMars(base());
		expect(validateTrade(state, proposal({ creditsB: 100, spacesA: [MARS] }))).toEqual({
			ok: true,
			reason: null,
		});
	});

	it("rejects self-trades and bankrupt pilots", () => {
		const state = p0OwnsMars(base());
		const self = validateTrade(state, proposal({ proposerId: 0, recipientId: 0, creditsA: 10 }));
		expect(self.ok).toBe(false);
		expect(self.reason).toMatch(/themselves/i);

		const bankrupt: GameState = {
			...state,
			players: state.players.map((p) => (p.id === 1 ? { ...p, bankrupt: true } : p)),
		};
		expect(validateTrade(bankrupt, proposal({ creditsA: 10 })).ok).toBe(false);
	});

	it("rejects credits beyond either hand's balance", () => {
		const state = p0OwnsMars(base());
		expect(validateTrade(state, proposal({ creditsA: 1501 })).reason).toMatch(/cannot spare/i);
		expect(validateTrade(state, proposal({ creditsB: 1501 })).reason).toMatch(/cannot pay/i);
		expect(validateTrade(state, proposal({ creditsA: -5 })).ok).toBe(false);
		expect(validateTrade(state, proposal({ creditsB: -1 })).ok).toBe(false);
	});

	it("rejects unknown, duplicate, foreign, upgraded, and mortgaged worlds", () => {
		const state = p0OwnsMars(base());
		expect(validateTrade(state, proposal({ spacesA: [99] })).reason).toMatch(/Unknown world/i);
		expect(validateTrade(state, proposal({ spacesA: [MARS, MARS] })).reason).toMatch(/twice/i);
		// P1 does not own Phobos.
		expect(validateTrade(state, proposal({ spacesA: [PHOBOS] })).reason).toMatch(/not yours/i);
		// Corner and card spaces are not tradable deeds.
		expect(
			validateTrade(
				{ ...state, ownership: { 0: { ownerId: 0, upgrades: 0, mortgaged: false } } },
				proposal({ spacesA: [0] }),
			).reason,
		).toMatch(/planets and galaxies/i);

		const upgraded: GameState = {
			...state,
			ownership: { ...state.ownership, [MARS]: { ownerId: 0, upgrades: 2, mortgaged: false } },
		};
		expect(validateTrade(upgraded, proposal({ spacesA: [MARS] })).reason).toMatch(/upgraded/i);

		const mortgaged: GameState = {
			...state,
			ownership: { ...state.ownership, [MARS]: { ownerId: 0, upgrades: 0, mortgaged: true } },
		};
		expect(validateTrade(mortgaged, proposal({ spacesA: [MARS] })).reason).toMatch(/mortgaged/i);
	});

	it("rejects thruster overhang and empty offers", () => {
		const state = p0OwnsMars(base());
		expect(validateTrade(state, proposal({ thrusters: 1 })).reason).toMatch(/not in hand/i);
		expect(validateTrade(state, proposal({ thrusters: -1 })).ok).toBe(false);
		expect(validateTrade(state, proposal()).reason).toMatch(/nothing to trade/i);
	});

	it("validates the recipient side of a two-way swap", () => {
		const state: GameState = {
			...p0OwnsMars(base()),
			ownership: {
				...p0OwnsMars(base()).ownership,
				[PHOBOS]: { ownerId: 1, upgrades: 0, mortgaged: false },
			},
		};
		expect(validateTrade(state, proposal({ spacesB: [PHOBOS] })).ok).toBe(true);
		// P0 does not own Phobos — it cannot be requested from P1's side…
		expect(validateTrade(state, proposal({ spacesA: [PHOBOS] })).ok).toBe(false);
	});
});

describe("trade — atomic execution", () => {
	it("swaps ownership, credits, and kept cards in one transition", () => {
		const state: GameState = {
			...p0OwnsMars(base(), { keptCards: ["escape-thrusters-a", "escape-thrusters-b"] }),
			ownership: {
				...p0OwnsMars(base()).ownership,
				[PHOBOS]: { ownerId: 1, upgrades: 0, mortgaged: false },
			},
		};
		const deal = proposal({
			creditsA: 100,
			creditsB: 40,
			spacesA: [MARS],
			spacesB: [PHOBOS],
			thrusters: 1,
		});
		const result = executeTrade(state, deal);
		expect(result.events).toHaveLength(1);
		expect(result.events[0]).toEqual({
			kind: "trade-executed",
			proposerId: 0,
			recipientId: 1,
			creditsA: 100,
			creditsB: 40,
			spacesA: [MARS],
			spacesB: [PHOBOS],
			thrusters: 1,
		});
		// Ownership moved both ways; the deed arrives bare (un-upgraded).
		expect(result.state.ownership[MARS]).toEqual({ ownerId: 1, upgrades: 0, mortgaged: false });
		expect(result.state.ownership[PHOBOS]).toEqual({ ownerId: 0, upgrades: 0, mortgaged: false });
		// Credits: P0 −100 +40, P1 +100 −40.
		expect(result.state.players[0].credits).toBe(1500 - 100 + 40);
		expect(result.state.players[1].credits).toBe(1500 + 100 - 40);
		// One thruster left P0's hand deterministically (the first kept card).
		expect(result.state.players[0].keptCards).toEqual(["escape-thrusters-b"]);
		// The pending trade clears in the same transition.
		expect(result.state.pendingTrade).toBeNull();
	});

	it("a traded world that completes a color pair doubles its rent immediately", () => {
		// P0 (proposer) gives Mars to P1, who already owns Phobos → the red-frontier
		// pair lands with P1 and the System Bonus doubles Phobos' rent at once.
		const state: GameState = {
			...p0OwnsMars(base()),
			ownership: {
				...p0OwnsMars(base()).ownership,
				[PHOBOS]: { ownerId: 1, upgrades: 0, mortgaged: false },
			},
		};
		const before = computeRent(state.ownership, PHOBOS);
		expect(ownsColorPair(state.ownership, PHOBOS)).toBe(false);
		const result = executeTrade(state, proposal({ spacesA: [MARS] }));
		expect(ownsColorPair(result.state.ownership, PHOBOS)).toBe(true);
		// System Bonus is derived: the same landing now rents double.
		expect(computeRent(result.state.ownership, PHOBOS)).toBe(before * 2);
	});

	it("net worth follows the deed (Turn-Limit metric stays consistent)", () => {
		const state = p0OwnsMars(base());
		const before = netWorth(state.ownership, 0, 1500);
		const result = executeTrade(state, proposal({ creditsA: 200 }));
		// P0 gave 200 CR away: net worth drops by exactly 200 (no worlds moved).
		expect(netWorth(result.state.ownership, 0, result.state.players[0].credits)).toBe(before - 200);
		expect(netWorth(result.state.ownership, 1, result.state.players[1].credits)).toBe(
			netWorth(state.ownership, 1, 1500) + 200,
		);
	});

	it("invalid proposals are no-ops — state is never mutated", () => {
		const state = p0OwnsMars(base());
		for (const deal of [
			proposal({ creditsA: 99999 }),
			proposal({ spacesA: [PHOBOS] }),
			proposal({ thrusters: 3 }),
			proposal(),
		]) {
			const result = executeTrade(state, deal);
			expect(result.events).toEqual([]);
			expect(result.state).toBe(state);
		}
	});

	it("a pending proposal stored on the GameState executes atomically", () => {
		// The store parks the proposal on `pendingTrade`; executing it must
		// clear that field and transfer everything in one pass.
		const state = p0OwnsMars(base());
		const deal = proposal({ creditsA: 50, spacesA: [MARS] });
		const parked: GameState = { ...state, pendingTrade: deal };
		const result = executeTrade(parked, deal);
		expect(result.state.pendingTrade).toBeNull();
		expect(result.state.ownership[MARS]).toEqual({ ownerId: 1, upgrades: 0, mortgaged: false });
		expect(result.state.players[1].credits).toBe(1550);
	});
});
