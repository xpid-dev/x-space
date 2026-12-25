import { describe, expect, it } from "vitest";
import { blankOwnership, choose, makeState } from "../../../tests/fixtures/aiFixtures";
import { applyAiAction, fallbackAiAction } from "./ai";
import aiSource from "./ai.ts?raw";
import { BLACK_HOLE_FUEL_COST } from "./game";
import { createSeededRng } from "./rng";
import { emptyTradeOffer } from "./trade";
import type { AiProfile, GameState, Ownership } from "./types";

describe("AI decision engine purity and coverage", () => {
	it("keeps ai.ts free of Svelte, DOM, and localStorage imports", () => {
		expect(aiSource).not.toMatch(/from\s+["'][^"']*(svelte|stores|dom|localStorage)/i);
		expect(aiSource).not.toMatch(/\b(window|document|localStorage|sessionStorage)\b/);
	});

	it("covers force-phase and card decisions deterministically", () => {
		const roll = makeState("conservative", { phase: "awaiting-roll" });
		expect(choose(roll)).toEqual({ type: "roll" });
		expect(choose(roll, createSeededRng(1))).toEqual(choose(roll, createSeededRng(2)));

		const end = makeState("conservative", { phase: "awaiting-end-turn" });
		expect(choose(end)).toEqual({ type: "end-turn" });

		const over = makeState("conservative", { phase: "game-over" });
		expect(choose(over)).toEqual({ type: "game-over" });

		const ordinaryCard = makeState("aggressive", {
			phase: "card-draw",
			pendingCardId: "cosmic-dust",
		});
		expect(choose(ordinaryCard)).toEqual({ type: "card", choice: "acknowledge" });

		const thrusterCard = makeState("conservative", {
			phase: "card-draw",
			pendingCardId: "escape-thrusters",
		});
		expect(choose(thrusterCard)).toEqual({ type: "card", choice: "keep" });
	});

	it("diverges on buy reserves for ordinary planets, pairs, and galaxies", () => {
		const ordinary = (profile: AiProfile, credits: number) =>
			choose(
				makeState(profile, {
					phase: "buy-decision",
					credits,
					prompt: { spaceIndex: 5, playerId: 0 },
				}),
			);
		expect(ordinary("conservative", 350)).toEqual({ type: "buy", buy: true });
		expect(ordinary("conservative", 349)).toEqual({ type: "buy", buy: false });
		expect(ordinary("aggressive", 160)).toEqual({ type: "buy", buy: true });
		expect(ordinary("aggressive", 159)).toEqual({ type: "buy", buy: false });

		const pairOwnership = blankOwnership();
		pairOwnership[2] = { ownerId: 0, level: 0, mortgaged: false };
		const pair = (profile: AiProfile, credits: number) =>
			choose(
				makeState(profile, {
					phase: "buy-decision",
					credits,
					ownership: pairOwnership,
					prompt: { spaceIndex: 1, playerId: 0 },
				}),
			);
		expect(pair("conservative", 180)).toEqual({ type: "buy", buy: true });
		expect(pair("conservative", 179)).toEqual({ type: "buy", buy: false });
		expect(pair("aggressive", 60)).toEqual({ type: "buy", buy: true });

		const galaxy = (profile: AiProfile, credits: number, extraGalaxy: boolean) => {
			const ownership = blankOwnership();
			if (extraGalaxy) ownership[10] = { ownerId: 0, level: 0, mortgaged: false };
			return choose(
				makeState(profile, {
					phase: "buy-decision",
					credits,
					ownership,
					prompt: { spaceIndex: 3, playerId: 0 },
				}),
			);
		};
		expect(galaxy("conservative", 360, false)).toEqual({ type: "buy", buy: true });
		expect(galaxy("conservative", 359, false)).toEqual({ type: "buy", buy: false });
		expect(galaxy("conservative", 270, true)).toEqual({ type: "buy", buy: true });
		expect(galaxy("conservative", 269, true)).toEqual({ type: "buy", buy: false });
		expect(galaxy("aggressive", 180, false)).toEqual({ type: "buy", buy: true });
		expect(galaxy("aggressive", 179, false)).toEqual({ type: "buy", buy: false });

		const unaffordable = choose(
			makeState("aggressive", {
				phase: "buy-decision",
				credits: 0,
				prompt: { spaceIndex: 5, playerId: 0 },
			}),
		);
		expect(unaffordable).toEqual({ type: "buy", buy: false });
	});

	it("diverges on upgrade reserves and declines blocked upgrades", () => {
		const ownership = blankOwnership();
		ownership[1] = { ownerId: 0, level: 1, mortgaged: false };
		const upgrade = (profile: AiProfile, credits: number) =>
			choose(
				makeState(profile, {
					phase: "upgrade-decision",
					credits,
					ownership,
					prompt: { spaceIndex: 1, playerId: 0 },
				}),
			);
		expect(upgrade("conservative", 250)).toEqual({ type: "upgrade", build: true });
		expect(upgrade("conservative", 249)).toEqual({ type: "upgrade", build: false });
		expect(upgrade("aggressive", 70)).toEqual({ type: "upgrade", build: true });
		expect(upgrade("aggressive", 69)).toEqual({ type: "upgrade", build: false });

		const blocked = choose(
			makeState("aggressive", {
				phase: "upgrade-decision",
				credits: 1500,
				ownership: ownership.map((entry, index) =>
					index === 1 ? { ownerId: 0, level: 4, mortgaged: false } : entry,
				),
				prompt: { spaceIndex: 1, playerId: 0 },
			}),
		);
		expect(blocked).toEqual({ type: "upgrade", build: false });
	});

	it("chooses Black Hole escape actions by thruster, fuel reserve, and profile", () => {
		const blackHole = (profile: AiProfile, credits: number, heldThrusters: string[] = []) =>
			choose(
				makeState(profile, {
					phase: "black-hole-choice",
					credits,
					heldThrusters,
				}),
			);
		expect(blackHole("conservative", 1500, ["escape-thrusters"])).toEqual({
			type: "black-hole",
			action: "thruster",
		});
		expect(blackHole("conservative", BLACK_HOLE_FUEL_COST + 160)).toEqual({
			type: "black-hole",
			action: "pay",
		});
		expect(blackHole("conservative", BLACK_HOLE_FUEL_COST + 159)).toEqual({
			type: "black-hole",
			action: "stay",
		});
		expect(blackHole("aggressive", BLACK_HOLE_FUEL_COST)).toEqual({
			type: "black-hole",
			action: "pay",
		});
		expect(blackHole("aggressive", BLACK_HOLE_FUEL_COST - 1)).toEqual({
			type: "black-hole",
			action: "stay",
		});
	});

	it("diverges on Hostile Takeover pair, price, and reserve thresholds", () => {
		const takeover = (
			profile: AiProfile,
			credits: number,
			spaceIndex: number,
			ownership: (Ownership | null)[],
		) =>
			choose(
				makeState(profile, {
					phase: "takeover-decision",
					credits,
					ownership,
					prompt: { spaceIndex, playerId: 0 },
				}),
			);

		const lowPriceOwnership = blankOwnership();
		lowPriceOwnership[1] = { ownerId: 1, level: 0, mortgaged: false };
		// Mercury (60 CR base → 120 CR takeover) is below the Conservative minimum.
		expect(takeover("conservative", 1500, 1, lowPriceOwnership)).toEqual({
			type: "takeover",
			accept: false,
		});
		expect(takeover("aggressive", 120, 1, lowPriceOwnership)).toEqual({
			type: "takeover",
			accept: true,
		});

		const highPriceOwnership = blankOwnership();
		highPriceOwnership[15] = { ownerId: 1, level: 0, mortgaged: false };
		// Saturn (200 CR base → 400 CR takeover): Conservative requires 720 CR total.
		expect(takeover("conservative", 720, 15, highPriceOwnership)).toEqual({
			type: "takeover",
			accept: true,
		});
		expect(takeover("conservative", 719, 15, highPriceOwnership)).toEqual({
			type: "takeover",
			accept: false,
		});
		expect(takeover("aggressive", 400, 15, highPriceOwnership)).toEqual({
			type: "takeover",
			accept: true,
		});

		const pairOwnership = blankOwnership();
		pairOwnership[15] = { ownerId: 0, level: 0, mortgaged: false };
		pairOwnership[16] = { ownerId: 1, level: 0, mortgaged: false };
		// Titan (220 CR base → 440 CR takeover) completes Conservative's ringed pair.
		expect(takeover("conservative", 580, 16, pairOwnership)).toEqual({
			type: "takeover",
			accept: true,
		});
		expect(takeover("conservative", 579, 16, pairOwnership)).toEqual({
			type: "takeover",
			accept: false,
		});
		expect(takeover("aggressive", 440, 16, pairOwnership)).toEqual({
			type: "takeover",
			accept: true,
		});
		expect(takeover("aggressive", 439, 16, pairOwnership)).toEqual({
			type: "takeover",
			accept: false,
		});
	});

	it("diverges on liquidation ordering and declares bankruptcy only as a last resort", () => {
		const ownership = blankOwnership();
		ownership[1] = { ownerId: 0, level: 1, mortgaged: false }; // pair asset, sell upgrade
		ownership[2] = { ownerId: 0, level: 0, mortgaged: false }; // pair asset
		ownership[5] = { ownerId: 0, level: 0, mortgaged: false }; // unpaired asset

		const conservative = makeState("conservative", {
			phase: "liquidation",
			credits: 0,
			ownership,
			debtAmount: 500,
			prompt: null,
		});
		expect(choose(conservative)).toEqual({ type: "mortgage", index: 5 });

		const aggressive = makeState("aggressive", {
			phase: "liquidation",
			credits: 0,
			ownership,
			debtAmount: 500,
			prompt: null,
		});
		expect(choose(aggressive)).toEqual({ type: "sell-upgrade", index: 1 });

		const noAssets = makeState("conservative", {
			phase: "liquidation",
			credits: 0,
			ownership: blankOwnership(),
			debtAmount: 500,
			prompt: null,
		});
		expect(choose(noAssets)).toEqual({ type: "bankruptcy" });

		const afterSell = applyAiAction(
			aggressive,
			{ type: "sell-upgrade", index: 1 },
			createSeededRng(3),
		);
		expect(afterSell.phase).toBe("liquidation");
		expect(choose(afterSell)).toEqual({ type: "mortgage", index: 1 });
		expect(afterSell.ownership[1]?.level).toBe(0);
	});
});

describe("AI action application and fallback", () => {
	it("applies canonical transitions and retries with the fallback when rejected", () => {
		const state = makeState("aggressive", { phase: "awaiting-roll" });
		const rolled = applyAiAction(state, { type: "black-hole", action: "stay" }, createSeededRng(5));
		expect(rolled).not.toBe(state);
		expect(rolled.lastRoll).not.toBeNull();

		const end = makeState("conservative", { phase: "awaiting-end-turn" });
		const ended = applyAiAction(end, { type: "end-turn" }, createSeededRng(5));
		expect(ended.phase).toBe("awaiting-roll");

		const auction = makeState("aggressive", {
			phase: "auction",
			prompt: null,
			pendingAuction: {
				spaceIndex: 2,
				triggerPlayerId: 1,
				bidderIds: [0, 1],
				droppedIds: [],
				currentBidderId: 0,
				highBidderId: null,
				currentBid: 0,
				minIncrement: 3,
			},
		});
		const bid = applyAiAction(auction, choose(auction), createSeededRng(5));
		expect(bid.phase).toBe("auction");
		expect(bid.pendingAuction).toMatchObject({ currentBid: 6, highBidderId: 0 });
		const dropped = applyAiAction(auction, { type: "auction-drop" }, createSeededRng(5));
		expect(dropped.pendingAuction?.droppedIds).toEqual([0]);
	});

	it("keeps game-over terminal and throws loudly when no action can progress", () => {
		const terminal = makeState("conservative", { phase: "game-over" });
		expect(applyAiAction(terminal, { type: "game-over" }, createSeededRng(1))).toBe(terminal);

		const broken = {
			...makeState("conservative", { phase: "buy-decision" }),
			pendingPrompt: null,
		};
		expect(fallbackAiAction(broken)).toEqual({ type: "buy", buy: false });
		expect(() => applyAiAction(broken, { type: "buy", buy: false }, createSeededRng(1))).toThrow(
			"AI action made no progress in phase buy-decision",
		);
	});

	it("covers fallback actions for every phase", () => {
		const states: GameState[] = [
			makeState("conservative", { phase: "awaiting-roll" }),
			makeState("conservative", { phase: "black-hole-choice" }),
			makeState("conservative", { phase: "buy-decision" }),
			makeState("conservative", { phase: "upgrade-decision" }),
			makeState("conservative", { phase: "takeover-decision" }),
			makeState("conservative", { phase: "card-draw" }),
			makeState("conservative", { phase: "liquidation", prompt: null }),
			makeState("conservative", {
				phase: "auction",
				prompt: null,
				pendingAuction: {
					spaceIndex: 2,
					triggerPlayerId: 1,
					bidderIds: [0],
					droppedIds: [],
					currentBidderId: 0,
					highBidderId: null,
					currentBid: 0,
					minIncrement: 3,
				},
			}),
			makeState("conservative", {
				phase: "trade-review",
				prompt: null,
				pendingTrade: {
					proposerId: 1,
					recipientId: 0,
					resumePhase: "awaiting-roll",
					offer: { ...emptyTradeOffer(), creditsFromProposer: 50 },
				},
			}),
			makeState("conservative", { phase: "awaiting-end-turn" }),
			makeState("conservative", { phase: "game-over" }),
		];
		for (const state of states) {
			const action = fallbackAiAction(state);
			if (state.phase === "game-over") {
				expect(action).toEqual({ type: "game-over" });
				continue;
			}
			const next = applyAiAction(state, action, createSeededRng(13));
			expect(next, `fallback progressed from ${state.phase}`).not.toBe(state);
		}
	});
});
