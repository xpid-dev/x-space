import { describe, expect, it } from "vitest";
import { getSpace } from "./board";
import { nextUpgrade } from "./economy";
import { acceptTrade, createGame, declineTrade, proposeTrade } from "./game";
import { evaluateAiTrade } from "./trading";
import type { GameState, PlayerId, TradeOffer } from "./types";

function own(
	state: GameState,
	index: number,
	ownerId: PlayerId,
	patch: Partial<GameState["ownership"][number]> = {},
): GameState {
	return {
		...state,
		ownership: {
			...state.ownership,
			[index]: { ownerId, outposts: 0, starbase: false, mortgaged: false, ...patch },
		},
	};
}

function offer(partial: Partial<TradeOffer> = {}): TradeOffer {
	return {
		proposerId: 0,
		recipientId: 1,
		proposerCredits: 0,
		recipientCredits: 0,
		proposerIndices: [],
		recipientIndices: [],
		proposerThrusters: 0,
		recipientThrusters: 0,
		...partial,
	};
}

function withThrusters(state: GameState, id: PlayerId, count: number): GameState {
	return {
		...state,
		heldCards: {
			...state.heldCards,
			[id]: Array.from({ length: count }, (_, i) =>
				i % 2 ? "subspace:emergency-thrusters" : "subspace:escape-thrusters",
			),
		},
	};
}

describe("Direct Asset Trading", () => {
	it("human-to-human: proposal pends, accept swaps credits and ownership atomically", () => {
		let state = own(createGame(2, { rng: () => 0.5 }), 2, 0);
		state = own(state, 5, 1);
		const proposed = proposeTrade(state, offer({ proposerIndices: [2], recipientCredits: 60 }));
		expect(proposed.pendingTrade).toEqual(offer({ proposerIndices: [2], recipientCredits: 60 }));
		expect(proposed.ownership[2]?.ownerId).toBe(0); // not yet applied
		const accepted = acceptTrade(proposed);
		expect(accepted.pendingTrade).toBeNull();
		expect(accepted.ownership[2]?.ownerId).toBe(1);
		expect(accepted.players[0]?.credits).toBe(1560);
		expect(accepted.players[1]?.credits).toBe(1440);
		expect(accepted.log.at(-1)?.kind).toBe("trade");
	});

	it("decline clears only the pending trade", () => {
		const state = own(createGame(2, { rng: () => 0.5 }), 2, 0);
		const proposed = proposeTrade(state, offer({ proposerIndices: [2], recipientCredits: 60 }));
		const declined = declineTrade(proposed);
		expect(declined.pendingTrade).toBeNull();
		expect(declined.ownership[2]?.ownerId).toBe(0);
		expect(declined.players[0]?.credits).toBe(1500);
		expect(declined.log.at(-1)?.message).toContain("declined");
	});

	it("trading completes a pair and unlocks the Starbase tier", () => {
		let state = own(createGame(2, { rng: () => 0.5 }), 1, 0); // Mercury
		state = own(state, 2, 1); // Venus (player 1)
		state = own(state, 1, 0, { outposts: 3 }); // must be un-upgraded to trade; reset below
		state = own(state, 1, 0);
		const accepted = acceptTrade(
			proposeTrade(state, offer({ recipientIndices: [2], proposerCredits: 60 })),
		);
		expect(accepted.ownership[2]?.ownerId).toBe(0);
		const venus = getSpace(2);
		if (venus.kind !== "property") throw new Error("fixture");
		const venusOwnership = accepted.ownership[2];
		if (!venusOwnership) throw new Error("fixture");
		expect(nextUpgrade(accepted, venus, venusOwnership)).toBe("outpost");
		// With 3 outposts on Venus, the completed pair now gates the Starbase.
		const built = own(accepted, 2, 0, { outposts: 3 });
		const builtOwnership = built.ownership[2];
		if (!builtOwnership) throw new Error("fixture");
		expect(nextUpgrade(built, venus, builtOwnership)).toBe("starbase");
	});

	it("thruster cards move first-come and credits stay within balances", () => {
		const state = withThrusters(createGame(2, { rng: () => 0.5 }), 0, 2);
		const accepted = acceptTrade(
			proposeTrade(state, offer({ proposerThrusters: 1, recipientCredits: 50 })),
		);
		expect(accepted.heldCards[0]).toHaveLength(1);
		expect(accepted.heldCards[1]).toHaveLength(1);
		expect(accepted.players[0]?.credits).toBe(1550);
	});

	it("rejects upgraded, mortgaged, unowned, duplicate, and out-of-balance offers", () => {
		const base = createGame(2, { rng: () => 0.5 });
		const upgraded = own(base, 2, 0, { outposts: 1 });
		expect(() => proposeTrade(upgraded, offer({ proposerIndices: [2] }))).toThrow(/upgraded/);
		const mortgaged = own(base, 2, 0, { mortgaged: true });
		expect(() => proposeTrade(mortgaged, offer({ proposerIndices: [2] }))).toThrow(/mortgaged/);
		expect(() => proposeTrade(base, offer({ proposerIndices: [2] }))).toThrow(/not owned/);
		const owned = own(base, 2, 0);
		expect(() => proposeTrade(owned, offer({ proposerIndices: [2, 2] }))).toThrow(/Duplicate/);
		expect(() => proposeTrade(owned, offer({ proposerCredits: 1501 }))).toThrow(/cannot afford/);
		expect(() => proposeTrade(owned, offer({ recipientCredits: 1501 }))).toThrow(/cannot afford/);
		expect(() => proposeTrade(owned, offer({ proposerThrusters: 1 }))).toThrow(/Escape Thrusters/);
		expect(() => proposeTrade(owned, offer())).toThrow(/empty/);
		expect(() =>
			proposeTrade({ ...owned, currentPlayerIndex: 1 }, offer({ proposerId: 1, recipientId: 1 })),
		).toThrow(/yourself/);
		const wrongProposer = { ...owned, currentPlayerIndex: 1 };
		expect(() => proposeTrade(wrongProposer, offer())).toThrow(/current player/);
	});

	it("rejects trades while a pending action or pending trade exists", () => {
		const state = own(createGame(2, { rng: () => 0.5 }), 2, 0);
		const proposed = proposeTrade(state, offer({ proposerIndices: [2] }));
		expect(() => proposeTrade(proposed, offer({ proposerCredits: 10 }))).toThrow(
			/already awaiting/,
		);
		const pendingBuy = {
			...state,
			pendingAction: { type: "buy" as const, playerId: 0 as PlayerId, index: 1 },
		};
		expect(() => proposeTrade(pendingBuy, offer({ proposerIndices: [2] }))).toThrow(
			/pending action/,
		);
	});

	it("AI recipients accept fair trades, reject lopsided ones, and respect profile tolerance", () => {
		const aiPlayers = (profile: "conservative" | "aggressive") => ({
			name: "Bo",
			color: "#f472b6",
			icon: "satellite" as const,
			controller: "ai" as const,
			aiProfile: profile,
		});
		const base = createGame(2, {
			rng: () => 0.5,
			players: [{ name: "Ada", color: "#22d3ee", icon: "rocket" }, aiPlayers("conservative")],
		});
		const owned = own(base, 2, 0); // Venus worth 60
		// Fair: 60 CR for Venus.
		expect(evaluateAiTrade(owned, offer({ proposerIndices: [2], recipientCredits: 60 }))).toBe(
			true,
		);
		// Lopsided against the AI: pays 200 CR for a 60 CR Venus -> conservative rejects.
		expect(evaluateAiTrade(owned, offer({ proposerIndices: [2], recipientCredits: 200 }))).toBe(
			false,
		);
		// Aggressive tolerates 50 CR of lopsidedness: paying 100 for a 60 CR Venus (deficit 40) accepts.
		const aggressive = createGame(2, {
			rng: () => 0.5,
			players: [{ name: "Ada", color: "#22d3ee", icon: "rocket" }, aiPlayers("aggressive")],
		});
		expect(
			evaluateAiTrade(
				own(aggressive, 2, 0),
				offer({ proposerIndices: [2], recipientCredits: 100 }),
			),
		).toBe(true);
		// proposeTrade resolves AI offers synchronously.
		const accepted = proposeTrade(owned, offer({ proposerIndices: [2], recipientCredits: 60 }));
		expect(accepted.pendingTrade).toBeNull();
		expect(accepted.ownership[2]?.ownerId).toBe(1);
		const declined = proposeTrade(owned, offer({ proposerIndices: [2], recipientCredits: 200 }));
		expect(declined.pendingTrade).toBeNull();
		expect(declined.ownership[2]?.ownerId).toBe(0);
		expect(declined.log.at(-1)?.message).toContain("declined");
	});

	it("AI valuation never throws on invalid offers", () => {
		const base = createGame(2, { rng: () => 0.5 });
		expect(evaluateAiTrade(base, offer({ proposerIndices: [2] }))).toBe(false);
		expect(evaluateAiTrade(base, offer())).toBe(false);
	});
});
