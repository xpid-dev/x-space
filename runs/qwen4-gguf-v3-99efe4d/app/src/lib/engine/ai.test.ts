/**
 * AI decision engine suite (M6): every branch of chooseAiAction /
 * chooseLiquidationAction / applyAiAction, profile divergence on identical
 * states, determinism, purity, and the liquidation ordering contract.
 *
 * All states are built from the pure engine (createGame + replacePlayer +
 * withCredits) — no store, no DOM, no timers.
 */
import { describe, expect, it } from "vitest";
import {
	AI_PROFILE_SPECS,
	type AiTurnContext,
	applyAiAction,
	auctionValuation,
	chooseAiAction,
	chooseAuctionAction,
	chooseLiquidationAction,
	chooseTradeResponse,
	findPairBuyout,
	isAiPilot,
} from "./ai";
import { auctionBid, auctionDrop, openAuction } from "./auction";
import type { LandingDecision as LandingDecisionType } from "./economy";
import { priceOf, replacePlayer, withCredits } from "./economy";
import { createGame } from "./game";
import type { AiProfile, DrawnCard, GameState, TradeOffer } from "./types";

function ctx(
	phase: AiTurnContext["phase"],
	pendingDecision: LandingDecisionType | null = null,
	pendingCard: DrawnCard | null = null,
): AiTurnContext {
	return { phase, pendingDecision, pendingCard, pendingTrade: null, proposedTo: [] };
}

/** A two-pilot match with seat 0 flown by the AI under the given profile. */
function aiGame(profile: AiProfile = "conservative"): GameState {
	const base = createGame(2);
	return replacePlayer(base, 0, {
		...base.players[0],
		controller: "ai",
		aiProfile: profile,
	});
}

/** A two-pilot AI match with an open Orbital Auction on `index` (seat 0 lands). */
function aiAuctionOn(
	index: number,
	profile: AiProfile = "conservative",
	credits = 1500,
): GameState {
	let s = createGame(2);
	s = replacePlayer(s, 0, {
		...s.players[0],
		controller: "ai",
		aiProfile: profile,
		position: index,
		credits,
	});
	s = replacePlayer(s, 1, { ...s.players[1], controller: "ai", aiProfile: profile });
	return openAuction(s);
}

function patchPlayer(
	state: GameState,
	id: number,
	patch: Partial<GameState["players"][0]>,
): GameState {
	return replacePlayer(state, id, { ...state.players[id], ...patch });
}

const CARD: DrawnCard = { deck: "cosmicAnomaly", cardId: "eclipse", playerId: 0 };

describe("isAiPilot", () => {
	it("reads the seat controller", () => {
		expect(
			isAiPilot({ ...createGame(2).players[0], controller: "ai", aiProfile: "aggressive" }),
		).toBe(true);
		expect(isAiPilot(createGame(2).players[0])).toBe(false);
	});
});

describe("chooseAiAction — gating", () => {
	it("returns null when the match is over", () => {
		const state = { ...aiGame(), winner: 1 };
		expect(chooseAiAction(state, ctx("awaitingRoll"))).toBeNull();
	});

	it("returns null for a human seat", () => {
		expect(chooseAiAction(createGame(2), ctx("awaitingRoll"))).toBeNull();
	});

	it("returns null for an eliminated AI seat", () => {
		const state = patchPlayer(aiGame(), 0, { isEliminated: true });
		expect(chooseAiAction(state, ctx("awaitingRoll"))).toBeNull();
	});

	it("presents the card first, ahead of any decision or debt", () => {
		const state = aiGame();
		const withDebt = {
			...state,
			liquidation: { owed: 50, creditorId: 1, source: "rent" as const },
		};
		expect(
			chooseAiAction(withDebt, ctx("resolving", { kind: "buy", index: 1, price: 60 }, CARD)),
		).toEqual({
			kind: "dismissCard",
		});
	});

	it("rolls on a normal awaitingRoll turn and ends an awaitingEndTurn turn", () => {
		expect(chooseAiAction(aiGame(), ctx("awaitingRoll"))).toEqual({ kind: "roll" });
		expect(chooseAiAction(aiGame(), ctx("awaitingEndTurn"))).toEqual({ kind: "endTurn" });
	});

	it("holds (null) on a resolving turn with nothing pending", () => {
		expect(chooseAiAction(aiGame(), ctx("resolving"))).toBeNull();
	});
});

describe("chooseAiAction — Buy / Pass", () => {
	it("passes when the price is unaffordable (the engine would throw)", () => {
		const state = withCredits(aiGame(), 0, -1450); // 50₡ left
		const decision = { kind: "buy", index: 8, price: 220 } as const;
		expect(chooseAiAction(state, ctx("resolving", decision))).toEqual({ kind: "pass", index: 8 });
	});

	it("conservative passes a 220₡ buy at 400₡; aggressive buys it (reserve divergence)", () => {
		const decision = { kind: "buy", index: 8, price: 220 } as const;
		const rich = withCredits(aiGame("conservative"), 0, -1100); // 400₡
		expect(chooseAiAction(rich, ctx("resolving", decision))).toEqual({ kind: "pass", index: 8 });
		const richAggro = withCredits(aiGame("aggressive"), 0, -1100);
		expect(chooseAiAction(richAggro, ctx("resolving", decision))).toEqual({
			kind: "buy",
			index: 8,
		});
	});

	it("conservative buys a PAIR-COMPLETING planet the waiver unlocks (same credits, no pair = pass)", () => {
		// Owning Mercury (1), landing on Venus (2, 100₡) with 420₡:
		// pair waiver drops the reserve to 100₡ → buy. Without the pair: pass.
		const decision = { kind: "buy", index: 2, price: 100 } as const;
		const owned = { ...withCredits(aiGame("conservative"), 0, -1080), owners: { 1: 0 } }; // 420₡
		expect(chooseAiAction(owned, ctx("resolving", decision))).toEqual({ kind: "buy", index: 2 });
		const noPair = withCredits(aiGame("conservative"), 0, -1080);
		expect(chooseAiAction(noPair, ctx("resolving", decision))).toEqual({ kind: "pass", index: 2 });
	});

	it("both profiles buy a cheap galaxy at full strength", () => {
		const decision = { kind: "buy", index: 3, price: 200 } as const;
		const state = withCredits(aiGame(), 0, -500); // 1000₡
		expect(chooseAiAction(state, ctx("resolving", decision))).toEqual({ kind: "buy", index: 3 });
	});
});

describe("chooseAiAction — Upgrades", () => {
	it("builds an Outpost while the profile buffer stays safe", () => {
		const decision = { kind: "upgrade", index: 1, level: 0, canStarbase: false } as const;
		const state = withCredits(aiGame("conservative"), 0, -500); // 1000₡, outpost costs 30₡
		expect(chooseAiAction(state, ctx("resolving", decision))).toEqual({
			kind: "build",
			index: 1,
			tier: "outpost",
		});
	});

	it("declines when the buffer would drop below the reserve — aggressive still builds", () => {
		const decision = { kind: "upgrade", index: 1, level: 0, canStarbase: false } as const;
		const tight = withCredits(aiGame("conservative"), 0, -1100); // 400₡ − 30₡ = 370₡ < 400₡
		expect(chooseAiAction(tight, ctx("resolving", decision))).toEqual({
			kind: "declineUpgrade",
			index: 1,
		});
		const tightAggro = withCredits(aiGame("aggressive"), 0, -1100); // 370₡ ≥ 150₡
		expect(chooseAiAction(tightAggro, ctx("resolving", decision))).toEqual({
			kind: "build",
			index: 1,
			tier: "outpost",
		});
	});

	it("builds the Starbase when unlocked and affordable", () => {
		const decision = { kind: "upgrade", index: 1, level: 3, canStarbase: true } as const;
		const state = withCredits(aiGame("aggressive"), 0, -500); // 1000₡, starbase costs 60₡
		expect(chooseAiAction(state, ctx("resolving", decision))).toEqual({
			kind: "build",
			index: 1,
			tier: "starbase",
		});
	});
});

describe("chooseAiAction — Hostile Takeover", () => {
	const decision = { kind: "takeover", index: 2, price: 200, owner: 1 } as const;

	it("aggressive seizes anything affordable with a thin surplus", () => {
		const state = withCredits(aiGame("aggressive"), 0, -1100); // 400₡ ≥ 200₡ + 200₡
		expect(chooseAiAction(state, ctx("resolving", decision))).toEqual({
			kind: "acceptTakeover",
			index: 2,
		});
	});

	it("conservative declines a plain seizure (fat reserve, no pair)", () => {
		const state = withCredits(aiGame("conservative"), 0, -1100); // 400₡ < 200₡ + 600₡
		expect(chooseAiAction(state, ctx("resolving", decision))).toEqual({
			kind: "declineTakeover",
			index: 2,
		});
	});

	it("conservative seizes a PAIR-COMPLETING planet with a fat surplus", () => {
		const owned = { ...withCredits(aiGame("conservative"), 0, -500), owners: { 1: 0 } }; // 1000₡, pair
		expect(chooseAiAction(owned, ctx("resolving", decision))).toEqual({
			kind: "acceptTakeover",
			index: 2,
		});
	});

	it("declines (pays rent) when unaffordable, whatever the profile", () => {
		const poor = withCredits(aiGame("aggressive"), 0, -1400); // 100₡
		expect(chooseAiAction(poor, ctx("resolving", decision))).toEqual({
			kind: "declineTakeover",
			index: 2,
		});
	});
});

describe("chooseAiAction — Black Hole escape", () => {
	const trapped = (state: GameState, turns = 0): GameState =>
		patchPlayer(state, 0, { inBlackHole: true, position: 14, blackHoleTurns: turns });

	it("burns a held Escape Thrusters card — free release, always", () => {
		const state = patchPlayer(trapped(aiGame("conservative")), 0, {
			heldCards: ["escapeThrusters"],
		});
		expect(chooseAiAction(state, ctx("awaitingRoll"))).toEqual({ kind: "payFuel" });
	});

	it("aggressive pays fuel immediately; conservative rides out for doubles", () => {
		const state = trapped(withCredits(aiGame("aggressive"), 0, -1000), 0); // 500₡
		expect(chooseAiAction(state, ctx("awaitingRoll"))).toEqual({ kind: "payFuel" });
		const calm = trapped(withCredits(aiGame("conservative"), 0, -1000), 0);
		expect(chooseAiAction(calm, ctx("awaitingRoll"))).toEqual({ kind: "roll" });
	});

	it("conservative breaks out right before the 3rd trapped turn with a comfy balance", () => {
		const state = trapped(withCredits(aiGame("conservative"), 0, -1000), 2); // turns 2/3, 500₡
		expect(chooseAiAction(state, ctx("awaitingRoll"))).toEqual({ kind: "payFuel" });
	});

	it("rolls when fuel is unaffordable — doubles or auto-pay are the only exits", () => {
		const poor = trapped(withCredits(aiGame("aggressive"), 0, -1450)); // 50₡
		expect(chooseAiAction(poor, ctx("awaitingRoll"))).toEqual({ kind: "roll" });
	});
});

describe("chooseLiquidationAction — ordering contract", () => {
	it("returns null with no open debt", () => {
		expect(chooseLiquidationAction(aiGame())).toBeNull();
	});

	it("sells the LOWEST-sell-value upgrade first (least rent impact)", () => {
		// Mercury (1, price 60) at level 2 refunds 15₡; Venus (2, price 100) at
		// level 1 refunds 25₡ — the cheapest tier goes first.
		let state = aiGame();
		state = { ...state, owners: { 1: 0, 2: 0 }, upgrades: { 1: 2, 2: 1 } };
		state = { ...state, liquidation: { owed: 90, creditorId: 1, source: "rent" } };
		expect(chooseLiquidationAction(state)).toEqual({ kind: "sell", index: 1 });
	});

	it("mortgages the CHEAPEST holding when no upgrades stand", () => {
		let state = aiGame();
		state = { ...state, owners: { 1: 0, 8: 0 } }; // 30₡ vs 110₡ proceeds
		state = { ...state, liquidation: { owed: 40, creditorId: null, source: "fuel" } };
		expect(chooseLiquidationAction(state)).toEqual({ kind: "mortgage", index: 1 });
	});

	it("declares bankruptcy only when nothing is left to raise", () => {
		let state = aiGame();
		state = { ...state, owners: { 1: 0, 2: 0 }, mortgaged: { 1: true, 2: true } };
		state = { ...state, liquidation: { owed: 40, creditorId: 1, source: "rent" } };
		expect(chooseLiquidationAction(state)).toEqual({ kind: "bankrupt" });
	});

	it("an open debt outranks every landing decision", () => {
		let state = aiGame();
		state = { ...state, owners: { 1: 0 } };
		state = { ...state, liquidation: { owed: 40, creditorId: 1, source: "rent" } };
		const decision = { kind: "buy", index: 8, price: 220 } as const;
		expect(chooseAiAction(state, ctx("resolving", decision))).toEqual({
			kind: "mortgage",
			index: 1,
		});
	});
});

describe("profile divergence & determinism", () => {
	it("the two profiles differ on at least three canonical states", () => {
		// 1. Buy reserve (220₡ planet at 400₡ credits).
		const buyState = withCredits(aiGame("conservative"), 0, -1100);
		const buyAggro = withCredits(aiGame("aggressive"), 0, -1100);
		const buyDecision = { kind: "buy", index: 8, price: 220 } as const;
		expect(chooseAiAction(buyState, ctx("resolving", buyDecision))?.kind).toBe("pass");
		expect(chooseAiAction(buyAggro, ctx("resolving", buyDecision))?.kind).toBe("buy");
		// 2. Fuel appetite while trapped.
		const holeState = patchPlayer(withCredits(aiGame("conservative"), 0, -1000), 0, {
			inBlackHole: true,
			position: 14,
		});
		const holeAggro = patchPlayer(withCredits(aiGame("aggressive"), 0, -1000), 0, {
			inBlackHole: true,
			position: 14,
		});
		expect(chooseAiAction(holeState, ctx("awaitingRoll"))?.kind).toBe("roll");
		expect(chooseAiAction(holeAggro, ctx("awaitingRoll"))?.kind).toBe("payFuel");
		// 3. Takeover appetite (plain, pair-less seizure at 400₡).
		const takeDecision = { kind: "takeover", index: 2, price: 200, owner: 1 } as const;
		expect(chooseAiAction(buyState, ctx("resolving", takeDecision))?.kind).toBe("declineTakeover");
		expect(chooseAiAction(buyAggro, ctx("resolving", takeDecision))?.kind).toBe("acceptTakeover");
		// Sanity: the spec tables themselves diverge on every knob.
		expect(AI_PROFILE_SPECS.conservative.buyReserve).toBeGreaterThan(
			AI_PROFILE_SPECS.aggressive.buyReserve,
		);
	});

	it("is deterministic: identical inputs always yield the identical action", () => {
		const state = withCredits(aiGame("aggressive"), 0, -1100);
		const decision = { kind: "buy", index: 8, price: 220 } as const;
		const first = chooseAiAction(state, ctx("resolving", decision));
		for (let i = 0; i < 5; i += 1) {
			expect(chooseAiAction(state, ctx("resolving", decision))).toEqual(first);
		}
	});

	it("never mutates the state it reads (purity)", () => {
		const state = withCredits(aiGame(), 0, -1100);
		const snapshot = JSON.stringify(state);
		chooseAiAction(state, ctx("resolving", { kind: "buy", index: 8, price: 220 }));
		chooseLiquidationAction({
			...state,
			liquidation: { owed: 10, creditorId: null, source: "fuel" },
		});
		expect(JSON.stringify(state)).toBe(snapshot);
	});
});

describe("applyAiAction — the headless dispatch twin", () => {
	const rng = (): number => 0.5; // deterministic dice [4, 4]

	it("roll moves the ship with the injected RNG", () => {
		const next = applyAiAction(aiGame(), { kind: "roll" }, rng);
		expect(next.players[0].position).toBe(8); // 0 + 4 + 4
		expect(next.lastRoll?.dice).toEqual([4, 4]);
	});

	it("dismissCard is the identity headlessly (presentation is a view concern)", () => {
		const state = aiGame();
		expect(applyAiAction(state, { kind: "dismissCard" }, rng)).toBe(state);
	});

	it("buy claims the planet and spends the credits", () => {
		const next = applyAiAction(aiGame(), { kind: "buy", index: 1 }, rng);
		expect(next.owners[1]).toBe(0);
		expect(next.players[0].credits).toBe(1500 - 60);
	});

	it("pass routes to the Orbital Auction without changing ownership", () => {
		// M7: a pass on an unclaimed landing opens the gavel (the ship must stand
		// on the space — the auction opens where it landed).
		const landed = patchPlayer(aiGame(), 0, { position: 1 });
		const next = applyAiAction(landed, { kind: "pass", index: 1 }, rng);
		expect(next.owners[1]).toBeUndefined();
		expect(next.log.some((entry) => entry.text.includes("passed"))).toBe(true);
		expect(next.auction).not.toBeNull();
		expect(next.auction?.index).toBe(1);
		// Both seats are solvent at 1500₡, so both enter the roster.
		expect(next.auction?.activeBidders).toEqual([0, 1]);
	});

	it("build raises the upgrade tier and spends the outpost cost", () => {
		const owned = { ...aiGame(), owners: { 1: 0 } };
		const next = applyAiAction(owned, { kind: "build", index: 1, tier: "outpost" }, rng);
		expect(next.upgrades[1]).toBe(1);
		expect(next.players[0].credits).toBe(1500 - 30);
	});

	it("declineUpgrade logs the skip", () => {
		const owned = { ...aiGame(), owners: { 1: 0 } };
		const next = applyAiAction(owned, { kind: "declineUpgrade", index: 1 }, rng);
		expect(next.upgrades[1]).toBeUndefined();
		expect(next.log.at(-1)?.text).toContain("unupgraded");
	});

	it("acceptTakeover flips ownership and transfers the 2× price", () => {
		const rival = {
			...aiGame("aggressive"),
			owners: { 1: 1 },
			modifiers: { ...aiGame().modifiers, hostileTakeover: true },
		};
		const next = applyAiAction(rival, { kind: "acceptTakeover", index: 1 }, rng);
		expect(next.owners[1]).toBe(0);
		expect(next.players[0].credits).toBe(1500 - 120);
		expect(next.players[1].credits).toBe(1500 + 120);
	});

	it("declineTakeover falls back to paying the rent", () => {
		// The ship must actually STAND on the rival's planet for rent to fall due.
		const rival = { ...aiGame(), owners: { 1: 1 } };
		const standing = patchPlayer(rival, 0, { position: 1 });
		const next = applyAiAction(standing, { kind: "declineTakeover", index: 1 }, rng);
		expect(next.owners[1]).toBe(1);
		expect(next.players[0].credits).toBe(1500 - 6); // Mercury base rent
		expect(next.players[1].credits).toBe(1500 + 6);
	});

	it("payFuel frees a trapped ship", () => {
		const stuck = patchPlayer(aiGame("aggressive"), 0, { inBlackHole: true, position: 14 });
		const next = applyAiAction(stuck, { kind: "payFuel" }, rng);
		expect(next.players[0].inBlackHole).toBe(false);
		expect(next.players[0].credits).toBe(1500 - 100);
	});

	it("endTurn advances the clock", () => {
		const next = applyAiAction(aiGame(), { kind: "endTurn" }, rng);
		expect(next.currentPlayerIndex).toBe(1);
		expect(next.turnCount).toBe(1);
	});

	it("sell refunds a tier and mortgage flags the holding", () => {
		const owned = { ...aiGame(), owners: { 1: 0 }, upgrades: { 1: 1 } };
		const sold = applyAiAction(owned, { kind: "sell", index: 1 }, rng);
		// Selling the last tier drops the level back to 0 (the holding stands).
		expect(sold.upgrades[1]).toBe(0);
		expect(sold.players[0].credits).toBe(1500 + 15);
		const mortgaged = applyAiAction(
			{ ...aiGame(), owners: { 1: 0 } },
			{ kind: "mortgage", index: 1 },
			rng,
		);
		expect(mortgaged.mortgaged[1]).toBe(true);
		expect(mortgaged.players[0].credits).toBe(1500 + 30);
	});

	it("bankrupt eliminates the debtor", () => {
		const debtor = {
			...aiGame(),
			owners: { 1: 0 },
			liquidation: { owed: 90, creditorId: 1, source: "rent" as const },
		};
		const next = applyAiAction(debtor, { kind: "bankrupt" }, rng);
		expect(next.players[0].isEliminated).toBe(true);
		expect(next.liquidation).toBeNull();
	});
});

describe("M7: chooseAuctionAction — bidding bounds", () => {
	it("opens at the start bid when uncontested", () => {
		const state = aiAuctionOn(6); // Phobos, opening bid 18₡
		const action = chooseAuctionAction(state, state.players[0]);
		expect(action).toEqual({ kind: "auctionBid", amount: 18 });
	});

	it("counters at its ceiling when contested", () => {
		const opened = aiAuctionOn(6);
		const bid = auctionBid(opened, 0, 18); // contested → seat 1 to reply
		// Seat 1 (conservative, 1500₡, 350₡ reserve) values Phobos at list 180₡.
		const action = chooseAuctionAction(bid, bid.players[1]);
		expect(action).toEqual({ kind: "auctionBid", amount: 180 });
	});

	it("never overbids cash — drops when the reserve-adjusted ceiling is under the floor", () => {
		// 360₡ with a 350₡ reserve leaves 10₡ to bid — under Phobos's 18₡ open.
		const state = aiAuctionOn(6, "conservative", 360);
		expect(chooseAuctionAction(state, state.players[0])).toEqual({ kind: "auctionDrop" });
	});

	it("takes the final call at the minimum when it is the only bidder", () => {
		const opened = aiAuctionOn(6);
		const bid = auctionBid(opened, 0, 18);
		const dropped = auctionDrop(bid, 1); // seat 1 drops → seat 0 holds the call
		expect(dropped.auction?.activeBidders).toEqual([0]);
		// Final call: the minimum next bid (18₡ + 10₡ increment).
		expect(chooseAuctionAction(dropped, dropped.players[0])).toEqual({
			kind: "auctionBid",
			amount: 28,
		});
	});
});

describe("M7: chooseTradeResponse — accept/reject valuation", () => {
	const creditOffer = (fromCredits: number, toCredits: number): TradeOffer => ({
		fromId: 1,
		toId: 0,
		from: { credits: fromCredits, planetIndexes: [], galaxyIndexes: [], thrusters: 0 },
		to: { credits: toCredits, planetIndexes: [], galaxyIndexes: [], thrusters: 0 },
		proposedTurn: 0,
	});

	it("conservative accepts a clearly favorable offer (score ≥ 100)", () => {
		const s = aiGame("conservative");
		// Seat 0 receives 200₡, gives 50₡ → +150.
		expect(chooseTradeResponse(s, s.players[0], creditOffer(200, 50)).accept).toBe(true);
	});

	it("profiles diverge on a marginal offer (+50)", () => {
		const o = creditOffer(100, 50); // +50: under the conservative bar, over the aggressive one
		expect(
			chooseTradeResponse(aiGame("conservative"), aiGame("conservative").players[0], o).accept,
		).toBe(false);
		expect(
			chooseTradeResponse(aiGame("aggressive"), aiGame("aggressive").players[0], o).accept,
		).toBe(true);
	});

	it("both decline a losing offer (-50)", () => {
		const o = creditOffer(50, 100);
		expect(
			chooseTradeResponse(aiGame("conservative"), aiGame("conservative").players[0], o).accept,
		).toBe(false);
		expect(
			chooseTradeResponse(aiGame("aggressive"), aiGame("aggressive").players[0], o).accept,
		).toBe(false);
	});
});

describe("M7: findPairBuyout", () => {
	const pairGame = (profile: AiProfile = "conservative"): GameState => {
		const s = aiGame(profile);
		return { ...s, owners: { ...s.owners, 1: 0, 2: 1 } }; // P0 Mercury, P1 Venus
	};

	it("offers credits for the pair sibling it needs", () => {
		const buyout = findPairBuyout(pairGame(), pairGame().players[0], []);
		expect(buyout).not.toBeNull();
		expect(buyout?.toId).toBe(1); // Venus's owner
		expect(buyout?.to.planetIndexes).toEqual([2]);
		expect(buyout?.from.credits).toBe(Math.round(priceOf(2) * 1.5)); // 1.5× list
		expect(buyout?.from.planetIndexes).toEqual([]); // pays credits, not planets
	});

	it("honors the once-per-recipient memo", () => {
		const s = pairGame();
		expect(findPairBuyout(s, s.players[0], [1])).toBeNull(); // already pitched seat 1
	});

	it("returns null when it cannot afford the buyout", () => {
		// withCredits is a DELTA: 400 − 1500 drops seat 0 to 400₡ (under the 150₡ cost + reserve).
		const s = withCredits(pairGame(), 0, 400 - 1500);
		expect(findPairBuyout(s, s.players[0], [])).toBeNull();
	});

	it("skips an upgraded or mortgaged sibling", () => {
		const upgraded = { ...pairGame(), upgrades: { 2: 1 } };
		expect(findPairBuyout(upgraded, upgraded.players[0], [])).toBeNull();
		const mortgaged = { ...pairGame(), mortgaged: { 2: true } };
		expect(findPairBuyout(mortgaged, mortgaged.players[0], [])).toBeNull();
	});
});

describe("M7: auctionValuation", () => {
	it("values a pair-completing planet above list and a galaxy with synergy", () => {
		const s = { ...aiGame(), owners: { 1: 0 } }; // P0 owns Mercury
		// Venus (2) completes P0's innerRock pair → list + 50%.
		expect(auctionValuation(s, s.players[0], 2)).toBe(priceOf(2) + Math.round(priceOf(2) * 0.5));
		// Andromeda (3, galaxy) for a pilot owning none → list + capitalized synergy.
		expect(auctionValuation(s, s.players[0], 3)).toBeGreaterThan(priceOf(3));
	});
});
