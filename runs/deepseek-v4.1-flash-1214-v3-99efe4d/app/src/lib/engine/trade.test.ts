import { describe, expect, it } from "vitest";
import { ownsPair, rentForSpace } from "./economy";
import { createGame } from "./game";
import { netWorth } from "./modifiers";
import { createSeededRng } from "./rng";
import {
	emptyTradeOffer,
	proposeTrade,
	respondTrade,
	tradeOfferError,
	validateTradeOffer,
} from "./trade";
import type { GameState, Ownership, Player, TradeOffer } from "./types";

function own(ownerId: number, level: Ownership["level"] = 0, mortgaged = false): Ownership {
	return { ownerId, level, mortgaged };
}

function baseState(): GameState {
	const base = createGame(2, { rng: createSeededRng(21) });
	return {
		...base,
		ownership: base.ownership.map((entry, index) => {
			if (index === 1) return own(0);
			if (index === 2) return own(0);
			if (index === 3) return own(1);
			if (index === 5) return own(1, 1);
			return entry;
		}),
	};
}

function withPlayers(
	state: GameState,
	updates: { 0?: Partial<Player>; 1?: Partial<Player> },
): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === 0 ? { ...player, ...updates[0] } : { ...player, ...updates[1] },
		),
	};
}

function removeThrusterFromDeck(state: GameState): GameState {
	const decks = {
		...state.decks,
		"subspace-transmission": {
			...state.decks["subspace-transmission"],
			drawPile: state.decks["subspace-transmission"].drawPile.filter(
				(id) => id !== "escape-thrusters",
			),
		},
	};
	return { ...state, decks };
}

describe("direct asset trade validation", () => {
	it("rejects self, missing, bankrupt, negative, and over-budget offers", () => {
		const state = baseState();
		expect(tradeOfferError(state, 0, 0, { ...emptyTradeOffer(), creditsFromProposer: 10 })).toBe(
			"self-trade",
		);
		expect(tradeOfferError(state, 0, 99, { ...emptyTradeOffer(), creditsFromProposer: 10 })).toBe(
			"invalid-player",
		);
		expect(
			tradeOfferError(withPlayers(state, { 1: { bankrupt: true, active: false } }), 0, 1, {
				...emptyTradeOffer(),
				creditsFromProposer: 10,
			}),
		).toBe("invalid-bankrupt");
		expect(tradeOfferError(state, 0, 1, { ...emptyTradeOffer(), creditsFromProposer: -1 })).toBe(
			"negative-amount",
		);
		expect(tradeOfferError(state, 0, 1, { ...emptyTradeOffer(), creditsFromProposer: 1.5 })).toBe(
			"negative-amount",
		);
		expect(tradeOfferError(state, 0, 1, { ...emptyTradeOffer(), creditsFromProposer: 1501 })).toBe(
			"insufficient-credits",
		);
		expect(tradeOfferError(state, 0, 1, emptyTradeOffer())).toBe("empty-offer");
	});

	it("validates spaces, ownership, upgrade level, duplicates, and thrusters", () => {
		const state = baseState();
		expect(tradeOfferError(state, 0, 1, { ...emptyTradeOffer(), spacesFromProposer: [0] })).toBe(
			"invalid-space",
		);
		expect(tradeOfferError(state, 0, 1, { ...emptyTradeOffer(), spacesFromProposer: [3] })).toBe(
			"not-owned",
		);
		expect(tradeOfferError(state, 0, 1, { ...emptyTradeOffer(), spacesFromRecipient: [5] })).toBe(
			"upgraded-space",
		);
		expect(
			tradeOfferError(state, 0, 1, {
				...emptyTradeOffer(),
				spacesFromProposer: [1],
				spacesFromRecipient: [1],
			}),
		).toBe("duplicate-space");
		expect(
			tradeOfferError(state, 0, 1, {
				...emptyTradeOffer(),
				spacesFromProposer: [1, 1],
			}),
		).toBe("duplicate-space");
		expect(
			tradeOfferError(state, 0, 1, {
				...emptyTradeOffer(),
				thrusterIdsFromProposer: ["hull-repair"],
			}),
		).toBe("invalid-thruster");
		expect(
			tradeOfferError(state, 0, 1, {
				...emptyTradeOffer(),
				thrusterIdsFromProposer: ["escape-thrusters"],
			}),
		).toBe("invalid-thruster");
	});

	it("accepts mixed credits, bare spaces, and held thrusters", () => {
		let state = removeThrusterFromDeck(baseState());
		state = withPlayers(state, { 0: { heldThrusters: ["escape-thrusters"] } });
		const offer: TradeOffer = {
			creditsFromProposer: 120,
			creditsFromRecipient: 40,
			spacesFromProposer: [1],
			spacesFromRecipient: [3],
			thrusterIdsFromProposer: ["escape-thrusters"],
			thrusterIdsFromRecipient: [],
		};
		expect(tradeOfferError(state, 0, 1, offer)).toBeNull();
		expect(validateTradeOffer(state, 0, 1, offer)).toBe(true);
	});
});

describe("direct asset trade transitions", () => {
	it("proposes from either turn-management phase, snapshots the offer, and rejects invalid turns", () => {
		const state = baseState();
		const input = {
			...emptyTradeOffer(),
			creditsFromProposer: 100,
			spacesFromRecipient: [3],
		};
		const proposed = proposeTrade(state, 0, 1, input);
		expect(proposed.phase).toBe("trade-review");
		expect(proposed.pendingTrade).toEqual({
			proposerId: 0,
			recipientId: 1,
			resumePhase: "awaiting-roll",
			offer: input,
		});
		input.spacesFromRecipient.push(1);
		expect(proposed.pendingTrade?.offer.spacesFromRecipient).toEqual([3]);

		const cleanOffer: TradeOffer = {
			...emptyTradeOffer(),
			creditsFromProposer: 100,
			spacesFromRecipient: [3],
		};
		const endPhase = proposeTrade({ ...state, phase: "awaiting-end-turn" }, 0, 1, cleanOffer);
		expect(endPhase.pendingTrade?.resumePhase).toBe("awaiting-end-turn");

		expect(proposeTrade(state, 1, 0, cleanOffer)).toBe(state);
		const buyPhase = { ...state, phase: "buy-decision" as const };
		expect(proposeTrade(buyPhase, 0, 1, cleanOffer)).toBe(buyPhase);
		const withPending = {
			...state,
			pendingAuction: {
				spaceIndex: 2,
				triggerPlayerId: 0,
				bidderIds: [1],
				droppedIds: [],
				currentBidderId: 1,
				highBidderId: null,
				currentBid: 0,
				minIncrement: 3,
			},
		};
		expect(proposeTrade(withPending, 0, 1, cleanOffer)).toBe(withPending);
	});

	it("declines atomically and resumes the prior phase", () => {
		const state = { ...baseState(), phase: "awaiting-end-turn" as const };
		const proposed = proposeTrade(state, 0, 1, {
			...emptyTradeOffer(),
			creditsFromProposer: 100,
		});
		const declined = respondTrade(proposed, false);
		expect(declined.phase).toBe("awaiting-end-turn");
		expect(declined.pendingTrade).toBeNull();
		expect(declined.players).toEqual(state.players);
		expect(declined.ownership).toEqual(state.ownership);
		expect(declined.lastEvent).toEqual({
			type: "trade-declined",
			proposerId: 0,
			recipientId: 1,
		});
	});

	it("settles credits, ownership, thrusters, bonuses, and net worth atomically on accept", () => {
		let state = removeThrusterFromDeck(baseState());
		state = withPlayers(state, {
			0: { heldThrusters: ["escape-thrusters"], credits: 1500 },
			1: { credits: 1500 },
		});
		// Player 0 gives Mercury (1) + 120 CR; player 1 gives Andromeda galaxy (3) + 40 CR.
		const snapshot = state;
		const proposed = proposeTrade(state, 0, 1, {
			creditsFromProposer: 120,
			creditsFromRecipient: 40,
			spacesFromProposer: [1],
			spacesFromRecipient: [3],
			thrusterIdsFromProposer: ["escape-thrusters"],
			thrusterIdsFromRecipient: [],
		});
		const accepted = respondTrade(proposed, true);
		expect(accepted.phase).toBe("awaiting-roll");
		expect(accepted.pendingTrade).toBeNull();
		expect(accepted.players[0]).toMatchObject({ credits: 1420, heldThrusters: [] });
		expect(accepted.players[1]).toMatchObject({
			credits: 1580,
			heldThrusters: ["escape-thrusters"],
		});
		expect(accepted.ownership[1]).toEqual(own(1));
		expect(accepted.ownership[3]).toEqual(own(0));
		expect(accepted.ownership[2]).toEqual(own(0));
		expect(accepted.ownership[5]).toEqual(own(1, 1));
		// Ownership-derived pair bonuses and net worth refresh from the new ledger.
		expect(ownsPair(accepted, 0, "inner-rock")).toBe(false);
		expect(ownsPair(accepted, 1, "inner-rock")).toBe(false);
		expect(rentForSpace(accepted, 2)).toBe(12);
		expect(netWorth(accepted, 0)).not.toBe(netWorth(snapshot, 0));
		expect(accepted.lastEvent).toMatchObject({
			type: "trade",
			proposerId: 0,
			recipientId: 1,
			creditsProposer: 120,
			creditsRecipient: 40,
			spacesProposer: [1],
			spacesRecipient: [3],
			thrustersProposer: ["escape-thrusters"],
			thrustersRecipient: [],
		});
		// Input state was never mutated.
		expect(snapshot.ownership[1]).toEqual(own(0));
		expect(snapshot.players[0]?.heldThrusters).toEqual(["escape-thrusters"]);
	});

	it("preserves mortgage flags and revalidates tampered pending offers on acceptance", () => {
		const mortgaged: GameState = {
			...baseState(),
			ownership: baseState().ownership.map((entry, index) =>
				index === 2 ? own(0, 0, true) : entry,
			),
		};
		const proposed = proposeTrade(mortgaged, 0, 1, {
			...emptyTradeOffer(),
			spacesFromProposer: [2],
		});
		const accepted = respondTrade(proposed, true);
		expect(accepted.ownership[2]).toEqual(own(1, 0, true));

		const tampered: GameState = {
			...proposed,
			pendingTrade: proposed.pendingTrade
				? {
						...proposed.pendingTrade,
						offer: {
							...proposed.pendingTrade.offer,
							spacesFromProposer: [5],
						},
					}
				: null,
		};
		expect(respondTrade(tampered, true)).toBe(tampered);

		const overBudget: GameState = {
			...proposed,
			pendingTrade: proposed.pendingTrade
				? {
						...proposed.pendingTrade,
						offer: {
							...proposed.pendingTrade.offer,
							creditsFromProposer: 99999,
						},
					}
				: null,
		};
		expect(respondTrade(overBudget, true)).toBe(overBudget);
	});

	it("ignores trade actions outside trade-review", () => {
		const state = baseState();
		expect(respondTrade(state, true)).toBe(state);
		expect(respondTrade(state, false)).toBe(state);
	});
});
