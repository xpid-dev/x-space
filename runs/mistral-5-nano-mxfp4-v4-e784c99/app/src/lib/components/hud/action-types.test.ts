import { describe, expect, it } from "vitest";
import { passPurchase } from "$lib/engine/economy";
import { createGame } from "$lib/engine/game";
import { mortgageAsset, refinanceAsset, sellStructure } from "$lib/engine/liquidation";
import type { GameState, Resolution } from "$lib/engine/types";
import { canDispatchDecisionAction } from "./action-types";

function auctionFixture(): GameState {
	const base = createGame(2, undefined, () => 0.5);
	return passPurchase({
		...base,
		players: base.players.map((player) => (player.id === 0 ? { ...player, position: 2 } : player)),
		phase: "purchase",
		resolution: { kind: "purchase", playerId: 0, space: 2 },
	}).state;
}

function cardFixture() {
	const base = createGame(2, undefined, () => 0.5);
	return {
		...base,
		phase: "card",
		resolution: {
			kind: "card",
			playerId: 0,
			cardId: "anomaly-solar-flare",
			deck: "anomaly",
		},
	} satisfies GameState;
}

describe("decision action dispatcher guard", () => {
	it("rejects retained auction actions unless the exact resolution is ready", () => {
		const auction = auctionFixture();
		if (auction.phase !== "auction") throw new Error("Expected auction fixture");
		const resolution = auction.resolution;
		const action = { type: "auction-bid", amount: 10 } as const;
		expect(canDispatchDecisionAction(auction, action, false, resolution)).toBe(false);
		expect(canDispatchDecisionAction(auction, action, true, resolution)).toBe(true);
		expect(canDispatchDecisionAction(auction, action, true)).toBe(false);
		expect(canDispatchDecisionAction(auction, action, true, null)).toBe(false);
		expect(canDispatchDecisionAction(auction, action, true, { ...resolution })).toBe(false);
		const settled = { ...auction, phase: "roll", resolution: null } as const;
		expect(canDispatchDecisionAction(settled, action, true, resolution)).toBe(false);
	});

	it("default-denies every resolution action when its source is omitted", () => {
		const base = createGame(2, undefined, () => 0.5);
		const purchase = {
			...base,
			phase: "purchase",
			resolution: { kind: "purchase", playerId: 0, space: 2 },
		} satisfies GameState;
		const resolution = purchase.resolution;
		expect(canDispatchDecisionAction(purchase, { type: "pass" }, true)).toBe(false);
		expect(canDispatchDecisionAction(purchase, { type: "pass" }, true, resolution)).toBe(true);
		expect(canDispatchDecisionAction(purchase, { type: "purchase" }, true, resolution)).toBe(true);
		expect(canDispatchDecisionAction(purchase, { type: "card" }, true, resolution)).toBe(false);
	});

	it("requires card readiness and rejects stale or unrevealed acknowledgement", () => {
		const card = cardFixture();
		const resolution = card.resolution;
		expect(canDispatchDecisionAction(card, { type: "card" }, false, resolution)).toBe(false);
		expect(canDispatchDecisionAction(card, { type: "card" }, true, resolution)).toBe(true);
		expect(canDispatchDecisionAction(card, { type: "card" }, true, { ...resolution })).toBe(false);
		const settled = { ...card, phase: "end-turn", resolution: null } as const;
		expect(canDispatchDecisionAction(settled, { type: "card" }, true, resolution)).toBe(false);
	});

	it("invalidates retained asset buttons after a partial liquidation action", () => {
		const base = createGame(2, undefined, () => 0.5);
		const resolution = {
			kind: "liquidation",
			debtorId: 0,
			creditorId: 1,
			space: 1,
			amount: 100,
			reason: "rent",
		} as const;
		const state: GameState = {
			...base,
			phase: "liquidation",
			resolution,
			players: base.players.map((player) => (player.id === 0 ? { ...player, credits: 0 } : player)),
			holdings: {
				...base.holdings,
				1: { status: "owned", ownerId: 0, kind: "property", tier: 2, mortgaged: false },
			},
		};
		const sold = sellStructure(state, 1).state;
		expect(sold.resolution).not.toBe(resolution);
		expect(canDispatchDecisionAction(sold, { type: "sell", space: 1 }, true, resolution)).toBe(
			false,
		);
		expect(canDispatchDecisionAction(sold, { type: "sell", space: 1 }, true, sold.resolution)).toBe(
			true,
		);
	});

	it("invalidates a retained refinance after mortgage changes the resolution", () => {
		const base = createGame(2, undefined, () => 0.5);
		const resolution = { kind: "manage", playerId: 0, space: 1 } as const;
		const state: GameState = {
			...base,
			phase: "manage",
			resolution,
			holdings: {
				...base.holdings,
				1: { status: "owned", ownerId: 0, kind: "property", tier: 0, mortgaged: false },
			},
		};
		const mortgaged = mortgageAsset(state, 1).state;
		expect(mortgaged.resolution).not.toBe(resolution);
		expect(
			canDispatchDecisionAction(mortgaged, { type: "refinance", space: 1 }, true, resolution),
		).toBe(false);
		const refinanced = refinanceAsset(mortgaged, 1).state;
		expect(refinanced.resolution).not.toBe(mortgaged.resolution);
		expect(
			canDispatchDecisionAction(
				refinanced,
				{ type: "refinance", space: 1 },
				true,
				mortgaged.resolution,
			),
		).toBe(false);
	});

	it("keeps non-dialog phase checks explicit", () => {
		const base = createGame(2, undefined, () => 0.5);
		expect(canDispatchDecisionAction(base, { type: "roll" }, false)).toBe(true);
		expect(canDispatchDecisionAction(base, { type: "end-turn" }, false)).toBe(false);
		expect(
			canDispatchDecisionAction(
				base,
				{ type: "trade-offer", recipientId: 1, give: [], receive: [] },
				false,
			),
		).toBe(true);
		const resolution: Resolution = {
			kind: "liquidation",
			debtorId: 0,
			creditorId: null,
			space: 14,
			amount: 50,
			reason: "fee",
		};
		const liquidation: GameState = { ...base, phase: "liquidation", resolution };
		expect(canDispatchDecisionAction(liquidation, { type: "thruster" }, true, resolution)).toBe(
			true,
		);
		expect(canDispatchDecisionAction(liquidation, { type: "thruster" }, false, resolution)).toBe(
			false,
		);
	});
});
