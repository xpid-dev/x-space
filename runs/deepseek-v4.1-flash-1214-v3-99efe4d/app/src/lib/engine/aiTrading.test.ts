import { describe, expect, it } from "vitest";
import { blankOwnership, choose, makeState } from "../../../tests/fixtures/aiFixtures";
import { AI_STRATEGIES } from "./ai";
import { aiAuctionMaxBid, tradeValueForRecipient } from "./aiValuation";
import { emptyTradeOffer } from "./trade";
import type { AiProfile, PendingAuction, PendingTrade } from "./types";

describe("AI auction and trade valuation", () => {
	it("values auctions deterministically by profile, reserve, pair, galaxy, and credits", () => {
		const auction: PendingAuction = {
			spaceIndex: 2,
			triggerPlayerId: 1,
			bidderIds: [0, 1],
			droppedIds: [],
			currentBidderId: 0,
			highBidderId: null,
			currentBid: 0,
			minIncrement: 3,
		};
		const withAuction = (profile: AiProfile, credits: number, ownership = blankOwnership()) =>
			makeState(profile, {
				phase: "auction",
				credits,
				ownership,
				prompt: null,
				pendingAuction: auction,
			});

		const conservative = makeState("conservative", { pendingAuction: auction });
		const aggressive = makeState("aggressive", { pendingAuction: auction });
		const conservativePlayer = conservative.players[0];
		const aggressivePlayer = aggressive.players[0];
		if (!conservativePlayer || !aggressivePlayer) throw new Error("expected players");
		expect(aiAuctionMaxBid(conservative, conservativePlayer, AI_STRATEGIES.conservative)).toBe(54);
		expect(aiAuctionMaxBid(aggressive, aggressivePlayer, AI_STRATEGIES.aggressive)).toBe(69);
		expect(
			aiAuctionMaxBid(
				conservative,
				{ ...conservativePlayer, credits: 50 },
				AI_STRATEGIES.conservative,
			),
		).toBe(0);
		expect(
			aiAuctionMaxBid(aggressive, { ...aggressivePlayer, credits: 50 }, AI_STRATEGIES.aggressive),
		).toBe(50);

		const pairOwnership = blankOwnership();
		pairOwnership[1] = { ownerId: 0, level: 0, mortgaged: false };
		const pairState = withAuction("conservative", 1500, pairOwnership);
		const pairCons = pairState.players[0];
		if (!pairCons) throw new Error("expected player");
		expect(aiAuctionMaxBid(pairState, pairCons, AI_STRATEGIES.conservative)).toBe(72);
		const pairAgg = makeState("aggressive", {
			phase: "auction",
			ownership: pairOwnership,
			prompt: null,
			pendingAuction: auction,
		});
		const pairAggPlayer = pairAgg.players[0];
		if (!pairAggPlayer) throw new Error("expected player");
		expect(aiAuctionMaxBid(pairAgg, pairAggPlayer, AI_STRATEGIES.aggressive)).toBe(103);

		const galaxyOwnership = blankOwnership();
		galaxyOwnership[10] = { ownerId: 0, level: 0, mortgaged: false };
		const galaxyAuction: PendingAuction = { ...auction, spaceIndex: 3, minIncrement: 9 };
		const galaxyCons = makeState("conservative", {
			pendingAuction: galaxyAuction,
			ownership: galaxyOwnership,
		});
		const galaxyConsPlayer = galaxyCons.players[0];
		if (!galaxyConsPlayer) throw new Error("expected player");
		expect(aiAuctionMaxBid(galaxyCons, galaxyConsPlayer, AI_STRATEGIES.conservative)).toBe(186);
		const galaxyAgg = makeState("aggressive", {
			pendingAuction: galaxyAuction,
			ownership: galaxyOwnership,
		});
		const galaxyAggPlayer = galaxyAgg.players[0];
		if (!galaxyAggPlayer) throw new Error("expected player");
		expect(aiAuctionMaxBid(galaxyAgg, galaxyAggPlayer, AI_STRATEGIES.aggressive)).toBe(258);

		expect(choose(withAuction("conservative", 1500))).toEqual({ type: "auction-bid", amount: 6 });
		expect(choose(withAuction("aggressive", 6))).toEqual({ type: "auction-bid", amount: 6 });
		expect(choose(withAuction("conservative", 125))).toEqual({ type: "auction-drop" });
		const expensiveAuction: PendingAuction = {
			...auction,
			currentBid: 100,
			highBidderId: 1,
		};
		expect(
			choose(
				makeState("conservative", {
					phase: "auction",
					prompt: null,
					pendingAuction: expensiveAuction,
				}),
			),
		).toEqual({ type: "auction-drop" });
	});

	it("values trade offers deterministically for AI recipients", () => {
		const base = makeState("conservative", { phase: "trade-review", prompt: null });
		const recipient = base.players[0];
		if (!recipient) throw new Error("expected recipient");
		const pending = (offer: Partial<typeof base.pendingTrade>) =>
			({
				proposerId: 1,
				recipientId: 0,
				resumePhase: "awaiting-roll",
				offer: emptyTradeOffer(),
				...offer,
			}) as PendingTrade;

		const creditsIn = pending({
			offer: { ...emptyTradeOffer(), creditsFromProposer: 100 },
		});
		expect(tradeValueForRecipient(base, creditsIn, recipient, AI_STRATEGIES.conservative)).toBe(
			100,
		);

		const thrusterIn = pending({
			offer: { ...emptyTradeOffer(), thrusterIdsFromProposer: ["escape-thrusters"] },
		});
		expect(tradeValueForRecipient(base, thrusterIn, recipient, AI_STRATEGIES.conservative)).toBe(
			80,
		);
		expect(tradeValueForRecipient(base, thrusterIn, recipient, AI_STRATEGIES.aggressive)).toBe(100);

		const pairOwnership = blankOwnership();
		pairOwnership[1] = { ownerId: 0, level: 0, mortgaged: false };
		const pairState = makeState("conservative", {
			phase: "trade-review",
			prompt: null,
			ownership: pairOwnership,
		});
		const pairRecipient = pairState.players[0];
		if (!pairRecipient) throw new Error("expected recipient");
		const pairIn = pending({
			offer: { ...emptyTradeOffer(), spacesFromProposer: [2] },
		});
		expect(
			tradeValueForRecipient(pairState, pairIn, pairRecipient, AI_STRATEGIES.conservative),
		).toBe(75);
		expect(tradeValueForRecipient(pairState, pairIn, pairRecipient, AI_STRATEGIES.aggressive)).toBe(
			81,
		);

		const fullPair = blankOwnership();
		fullPair[1] = { ownerId: 0, level: 0, mortgaged: false };
		fullPair[2] = { ownerId: 0, level: 0, mortgaged: false };
		const pairOutState = makeState("conservative", {
			phase: "trade-review",
			prompt: null,
			ownership: fullPair,
		});
		const pairOutRecipient = pairOutState.players[0];
		if (!pairOutRecipient) throw new Error("expected recipient");
		const pairOut = pending({
			offer: { ...emptyTradeOffer(), spacesFromRecipient: [1] },
		});
		expect(
			tradeValueForRecipient(pairOutState, pairOut, pairOutRecipient, AI_STRATEGIES.conservative),
		).toBe(-75);
		expect(
			tradeValueForRecipient(pairOutState, pairOut, pairOutRecipient, AI_STRATEGIES.aggressive),
		).toBe(-72);

		const galaxyOwnership = blankOwnership();
		galaxyOwnership[10] = { ownerId: 0, level: 0, mortgaged: false };
		const galaxyState = makeState("conservative", {
			phase: "trade-review",
			prompt: null,
			ownership: galaxyOwnership,
		});
		const galaxyRecipient = galaxyState.players[0];
		if (!galaxyRecipient) throw new Error("expected recipient");
		const galaxyIn = pending({
			offer: { ...emptyTradeOffer(), spacesFromProposer: [3] },
		});
		expect(
			tradeValueForRecipient(galaxyState, galaxyIn, galaxyRecipient, AI_STRATEGIES.conservative),
		).toBeCloseTo(180 * 1.12, 5);
	});

	it("resolves AI trade reviews using the recipient actor and deterministic thresholds", () => {
		const offer = (creditsFromProposer: number, creditsFromRecipient = 0): PendingTrade => ({
			proposerId: 1,
			recipientId: 0,
			resumePhase: "awaiting-roll",
			offer: { ...emptyTradeOffer(), creditsFromProposer, creditsFromRecipient },
		});
		const accepting = makeState("conservative", {
			phase: "trade-review",
			prompt: null,
			pendingTrade: offer(80),
		});
		// currentPlayerIndex is proposer 1, but trade-review active actor is recipient 0.
		accepting.currentPlayerIndex = 1;
		expect(choose(accepting)).toEqual({ type: "trade", accept: true });
		const borderline = {
			...accepting,
			pendingTrade: offer(0, 80),
		};
		expect(choose(borderline)).toEqual({ type: "trade", accept: false });
		const withThruster = {
			...accepting,
			pendingTrade: {
				proposerId: 1,
				recipientId: 0,
				resumePhase: "awaiting-roll" as const,
				offer: {
					...emptyTradeOffer(),
					creditsFromProposer: 10,
					thrusterIdsFromProposer: ["escape-thrusters" as const],
				},
			},
		};
		expect(choose(withThruster)).toEqual({ type: "trade", accept: true });
	});
});
