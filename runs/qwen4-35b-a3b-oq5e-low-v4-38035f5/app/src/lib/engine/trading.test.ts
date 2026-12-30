/**
 * Milestone 7 — Direct Asset Trading engine tests (docs/8-milestone-trading-auctions.md §2, §5).
 *
 * Covers the validation matrix (self-trades, bankrupt parties, mortgaged/upgraded
 * sectors, over-balance credits, thruster counts, duplicates), the open/execute/close
 * transitions, atomic ownership + credit + Escape Thrusters transfers, net-worth
 * consistency through the canonical computeNetWorth formula, and the deterministic
 * AI valuation (accept fair, reject lopsided, never throw).
 */
import { describe, expect, it } from "vitest";
import { evaluateTrade } from "./ai";
import { ESCAPE_THRUSTERS_ID } from "./cards";
import { computeNetWorth } from "./economy";
import { createGame } from "./state";
import {
	closeTrade,
	countThrusters,
	describeTradeRejection,
	executeTrade,
	isValidTrade,
	openTrade,
} from "./trading";
import type { GameState, TradeOffer } from "./types";
import { STARTING_CREDITS } from "./types";

/** Two-commander state: seat 0 holds Mars (5), seat 1 holds Venus (2). */
function tradingState(): GameState {
	const base = createGame(2);
	return {
		...base,
		ownership: {
			5: { ownerId: 0, outposts: 0, mortgaged: false },
			2: { ownerId: 1, outposts: 0, mortgaged: false },
		},
	};
}

function offer(overrides: Partial<TradeOffer> = {}): TradeOffer {
	return {
		fromId: 0,
		toId: 1,
		from: { credits: 0, spaceIndices: [], thrusters: 0 },
		to: { credits: 0, spaceIndices: [], thrusters: 0 },
		...overrides,
	};
}

function withPlayer(
	state: GameState,
	id: number,
	patch: Partial<GameState["players"][number]>,
): GameState {
	return {
		...state,
		players: state.players.map((player) => (player.id === id ? { ...player, ...patch } : player)),
	};
}

function player(state: GameState, id: number): GameState["players"][number] {
	const found = state.players.find((candidate) => candidate.id === id);
	if (!found) {
		throw new Error(`no commander at seat ${id}`);
	}
	return found;
}

describe("trade validation matrix", () => {
	it("accepts a legal credit + sector + thruster combination", () => {
		const state = withPlayer(tradingState(), 0, { hand: [ESCAPE_THRUSTERS_ID] });
		const valid = offer({
			from: { credits: 100, spaceIndices: [5], thrusters: 1 },
			to: { credits: 40, spaceIndices: [2], thrusters: 0 },
		});
		expect(describeTradeRejection(state, valid)).toBeNull();
		expect(isValidTrade(state, valid)).toBe(true);
	});

	it("rejects self-trades, bankrupt parties, and frozen matches", () => {
		const state = tradingState();
		expect(describeTradeRejection(state, offer({ toId: 0 }))).toMatch(/themselves/);
		expect(describeTradeRejection(withPlayer(state, 1, { bankrupt: true }), offer())).toMatch(
			/Bankrupt/,
		);
		expect(describeTradeRejection({ ...state, winnerId: 1 }, offer())).toMatch(/decided/);
	});

	it("rejects mortgaged, upgraded, foreign, and unowned sectors", () => {
		const base = tradingState();
		const mortgaged: GameState = {
			...base,
			ownership: { ...base.ownership, 5: { ownerId: 0, outposts: 0, mortgaged: true } },
		};
		expect(
			describeTradeRejection(
				mortgaged,
				offer({ from: { credits: 0, spaceIndices: [5], thrusters: 0 } }),
			),
		).toMatch(/mortgaged/);
		const upgraded: GameState = {
			...base,
			ownership: { ...base.ownership, 5: { ownerId: 0, outposts: 2, mortgaged: false } },
		};
		expect(
			describeTradeRejection(
				upgraded,
				offer({ from: { credits: 0, spaceIndices: [5], thrusters: 0 } }),
			),
		).toMatch(/upgraded/);
		// Seat 0 does not control Venus (2) — asking for it is fine, offering it is not.
		expect(
			describeTradeRejection(
				base,
				offer({ from: { credits: 0, spaceIndices: [2], thrusters: 0 } }),
			),
		).toMatch(/does not control/);
		expect(
			describeTradeRejection(base, offer({ to: { credits: 0, spaceIndices: [27], thrusters: 0 } })),
		).toMatch(/does not control/); // The Moon is unowned
		expect(
			describeTradeRejection(
				base,
				offer({ from: { credits: 0, spaceIndices: [7], thrusters: 0 } }),
			),
		).toMatch(/cannot be traded/); // Wormhole corner
	});

	it("rejects over-balance credits and thruster counts", () => {
		const state = tradingState();
		expect(
			describeTradeRejection(
				state,
				offer({ from: { credits: STARTING_CREDITS + 1, spaceIndices: [], thrusters: 0 } }),
			),
		).toMatch(/cannot cover/);
		expect(
			describeTradeRejection(
				state,
				offer({ from: { credits: -5, spaceIndices: [], thrusters: 0 } }),
			),
		).toMatch(/non-negative/);
		expect(
			describeTradeRejection(
				state,
				offer({ from: { credits: 0, spaceIndices: [], thrusters: 1 } }),
			),
		).toMatch(/Escape Thrusters/);
	});

	it("rejects duplicate sectors within a leg and sectors the requester does not control", () => {
		const state = tradingState();
		expect(
			describeTradeRejection(
				state,
				offer({ from: { credits: 0, spaceIndices: [5, 5], thrusters: 0 } }),
			),
		).toMatch(/Duplicate/);
		// A sector has one owner: seat 1 asking for Jupiter (12, owned by seat 0) is
		// rejected as foreign — the single-owner invariant subsumes cross-side overlap.
		const withJupiter: GameState = {
			...state,
			ownership: { ...state.ownership, 12: { ownerId: 0, outposts: 0, mortgaged: false } },
		};
		expect(
			describeTradeRejection(withJupiter, {
				fromId: 0,
				toId: 1,
				from: { credits: 0, spaceIndices: [], thrusters: 0 },
				to: { credits: 0, spaceIndices: [12], thrusters: 0 },
			}),
		).toMatch(/does not control/);
	});
});

describe("open / execute / close transitions", () => {
	it("opens only before rolling, only for the active commander, and only when valid", () => {
		const state = tradingState();
		expect(() =>
			openTrade(state, offer({ from: { credits: 50, spaceIndices: [], thrusters: 0 } })),
		).not.toThrow();
		const opened = openTrade(
			state,
			offer({ from: { credits: 50, spaceIndices: [], thrusters: 0 } }),
		);
		expect(opened.trade?.offer.from.credits).toBe(50);
		expect(opened.log[opened.log.length - 1]).toContain("Trade offer filed");
		// Not the proposer's bridge.
		expect(() => openTrade({ ...state, currentPlayerIndex: 1 }, offer())).toThrow(
			/active commander/,
		);
		// Mid-decision (after a roll) is too late.
		expect(() => openTrade({ ...state, phase: "decision" }, offer())).toThrow(/before rolling/);
		// Invalid offers never open.
		expect(() => openTrade(state, offer({ toId: 0 }))).toThrow(/themselves/);
	});

	it("executes atomically: credits, sectors, thrusters, System Bonus consistency, log", () => {
		let state = withPlayer(tradingState(), 0, { hand: [ESCAPE_THRUSTERS_ID] });
		state = withPlayer(state, 1, { hand: [] });
		const proposed = openTrade(
			state,
			offer({
				from: { credits: 100, spaceIndices: [5], thrusters: 1 },
				to: { credits: 40, spaceIndices: [], thrusters: 0 },
			}),
		);
		const beforeWorth0 = computeNetWorth(proposed, 0);
		const executed = executeTrade(proposed);

		// Credits move both ways exactly.
		expect(executed.players[0]?.credits).toBe(STARTING_CREDITS - 100 + 40);
		expect(executed.players[1]?.credits).toBe(STARTING_CREDITS + 100 - 40);
		// Ownership transfers with a clean record (no outposts, no mortgage → System
		// Bonus and Starbase eligibility recompute correctly for the new owner).
		expect(executed.ownership[5]).toEqual({ ownerId: 1, outposts: 0, mortgaged: false });
		// Escape Thrusters card moved from seat 0's hand to seat 1's.
		expect(countThrusters(player(executed, 0))).toBe(0);
		expect(countThrusters(player(executed, 1))).toBe(1);
		// Net worth is conserved modulo the credit transfer (assets trade at list).
		const worthDelta =
			computeNetWorth(executed, 0) +
			computeNetWorth(executed, 1) -
			(beforeWorth0 + computeNetWorth(proposed, 1));
		expect(worthDelta).toBe(0);
		expect(executed.trade).toBeNull();
		expect(executed.log[executed.log.length - 1]).toContain("TRADE EXECUTED");
		// The phase is untouched — trading happens before the roll.
		expect(executed.phase).toBe("awaiting-roll");
	});

	it("re-validates on execute (state drift can never smuggle an illegal trade)", () => {
		const state = openTrade(
			tradingState(),
			offer({ from: { credits: 500, spaceIndices: [], thrusters: 0 } }),
		);
		// Drain the proposer's balance after the offer was filed.
		const drained = withPlayer(state, 0, { credits: 10 });
		expect(() => executeTrade(drained)).toThrow(/cannot cover/);
	});

	it("declines and recalls clear the session with a dispatch line", () => {
		const state = openTrade(
			tradingState(),
			offer({ from: { credits: 50, spaceIndices: [], thrusters: 0 } }),
		);
		const declined = closeTrade(state, true);
		expect(declined.trade).toBeNull();
		expect(declined.log[declined.log.length - 1]).toContain("declined the trade offer");
		const recalled = closeTrade(state, false);
		expect(recalled.log[recalled.log.length - 1]).toContain("recalled");
		expect(() => closeTrade(state, true)).not.toThrow();
		expect(() => closeTrade({ ...state, trade: null }, true)).toThrow(/No trade offer pending/);
	});
});

describe("AI Pilot trade valuation (docs/8 §2)", () => {
	it("accepts fair and generous offers, rejects lopsided ones", () => {
		const state = tradingState();
		const generous = offer({ from: { credits: 500, spaceIndices: [], thrusters: 0 } });
		expect(evaluateTrade(state, generous, "conservative")).toBe("accept");
		expect(evaluateTrade(state, generous, "aggressive")).toBe("accept");

		const lopsided = offer({ to: { credits: 500, spaceIndices: [], thrusters: 0 } });
		expect(evaluateTrade(state, lopsided, "conservative")).toBe("decline");
		expect(evaluateTrade(state, lopsided, "aggressive")).toBe("decline");
	});

	it("profiles diverge on a marginally favorable asset swap", () => {
		// Seat 1 receives Mars (100) and gives Venus (80): net +20 — fair for an
		// aggressive pilot, below the conservative surplus threshold.
		const swap = offer({
			from: { credits: 0, spaceIndices: [5], thrusters: 0 },
			to: { credits: 0, spaceIndices: [2], thrusters: 0 },
		});
		expect(evaluateTrade(tradingState(), swap, "aggressive")).toBe("accept");
		expect(evaluateTrade(tradingState(), swap, "conservative")).toBe("decline");
		// Pair synergy for the recipient flips the conservative verdict: seat 1 already
		// holds Mercury (1), the inner-rock pair-mate of Mars — receiving Mars now
		// completes the System Bonus pair (+50%), so a pure acquisition clears the bar.
		const synergistic: GameState = {
			...tradingState(),
			ownership: {
				1: { ownerId: 1, outposts: 0, mortgaged: false }, // Mercury (pair-mate of Mars)
				2: { ownerId: 1, outposts: 0, mortgaged: false },
				5: { ownerId: 0, outposts: 0, mortgaged: false },
			},
		};
		const acquisition = offer({ from: { credits: 0, spaceIndices: [5], thrusters: 0 } });
		expect(evaluateTrade(synergistic, acquisition, "conservative")).toBe("accept");
		// ...and handing away a pair-completing sector costs the same premium — the
		// recipient demands compensation to give Mercury up.
		const givePairMate = offer({
			from: { credits: 0, spaceIndices: [], thrusters: 0 },
			to: { credits: 0, spaceIndices: [1], thrusters: 0 },
		});
		expect(evaluateTrade(synergistic, givePairMate, "aggressive")).toBe("decline");
	});

	it("never throws on malformed offers and prices Escape Thrusters", () => {
		const state = tradingState();
		expect(evaluateTrade(state, offer({ toId: 0 }), "aggressive")).toBe("decline"); // self-trade
		expect(
			evaluateTrade(
				state,
				offer({ from: { credits: STARTING_CREDITS, spaceIndices: [], thrusters: 0 } }),
				"conservative",
			),
		).toBe("accept");
		// A thruster request at 60 CR worth: giving one away needs compensation.
		const withCard = withPlayer(state, 1, { hand: [ESCAPE_THRUSTERS_ID] });
		const thrusterGive = offer({
			from: { credits: 0, spaceIndices: [], thrusters: 0 },
			to: { credits: 0, spaceIndices: [], thrusters: 0 },
		});
		// Seat 1 gives their thruster card for nothing → net −60 → decline.
		const askThruster = {
			...thrusterGive,
			to: { credits: 0, spaceIndices: [], thrusters: 1 },
		};
		expect(evaluateTrade(withCard, askThruster, "aggressive")).toBe("decline");
		const paidForIt = { ...askThruster, from: { credits: 80, spaceIndices: [], thrusters: 0 } };
		expect(evaluateTrade(withCard, paidForIt, "aggressive")).toBe("accept");
	});
});
