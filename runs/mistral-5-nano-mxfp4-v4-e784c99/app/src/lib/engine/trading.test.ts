import { describe, expect, it } from "vitest";
import { applyAiAction, chooseAiAction } from "./ai";
import { ESCAPE_THRUSTER_ID } from "./cards";
import { rentFor } from "./economy";
import { createGame, defaultPlayerSetup } from "./game";
import { ownedGalaxyCount, ownsPair } from "./holdings";
import { validateGameState } from "./save";
import type { TradeAsset } from "./trading";
import { acceptTrade, declineTrade, offerTrade, validateTradeAssets } from "./trading";
import type { GameState, Holding, PurchasableIndex, StructureTier } from "./types";
import { netWorth } from "./valuation";

function give(
	state: GameState,
	index: PurchasableIndex,
	ownerId: number,
	tier: StructureTier = 0,
	mortgaged = false,
): GameState {
	const holding: Holding =
		index === 3 || index === 10 || index === 17 || index === 24
			? { status: "owned", ownerId, kind: "galaxy", mortgaged }
			: { status: "owned", ownerId, kind: "property", tier, mortgaged };
	return { ...state, holdings: { ...state.holdings, [index]: holding } };
}

function withCard(state: GameState, ownerId: number): GameState {
	const pile = state.decks.transmission;
	const all = [...pile.draw, ...pile.discard];
	if (!all.includes(ESCAPE_THRUSTER_ID)) throw new Error("Thruster fixture missing");
	return {
		...state,
		players: state.players.map((player) =>
			player.id === ownerId ? { ...player, escapeThrusters: [ESCAPE_THRUSTER_ID] } : player,
		),
		decks: {
			...state.decks,
			transmission: {
				draw: pile.draw.filter((id) => id !== ESCAPE_THRUSTER_ID),
				discard: pile.discard.filter((id) => id !== ESCAPE_THRUSTER_ID),
			},
		},
	};
}

function fixture(): GameState {
	let state = createGame(2, undefined, () => 0.5);
	state = give(state, 1, 0);
	state = give(state, 2, 1);
	state = give(state, 3, 1, 0, true);
	return withCard(state, 1);
}

function proposal(state: GameState) {
	return offerTrade(
		state,
		1,
		[
			{ kind: "credits", amount: 100 },
			{ kind: "sector", space: 1 },
		],
		[
			{ kind: "sector", space: 2 },
			{ kind: "card", cardId: ESCAPE_THRUSTER_ID },
		],
	).state;
}

describe("direct asset trading", () => {
	it("atomically transfers credits, sectors, and kept cards without changing decks", () => {
		const state = fixture();
		const before = structuredClone(state);
		const pending = proposal(state);
		expect(pending.phase).toBe("trade");
		expect(state).toEqual(before);
		const decks = pending.decks;
		const accepted = acceptTrade(pending);
		expect(accepted.state.phase).toBe("roll");
		expect(accepted.state.players[0]?.credits).toBe(1400);
		expect(accepted.state.players[1]?.credits).toBe(1600);
		expect(accepted.state.holdings[1]).toMatchObject({ ownerId: 1 });
		expect(accepted.state.holdings[2]).toMatchObject({ ownerId: 0 });
		expect(accepted.state.players[0]?.escapeThrusters).toEqual([ESCAPE_THRUSTER_ID]);
		expect(accepted.state.players[1]?.escapeThrusters).toEqual([]);
		expect(accepted.state.decks).toEqual(decks);
		expect(netWorth(accepted.state, 0)).toBe(netWorth(state, 0) - 100);
		expect(netWorth(accepted.state, 1)).toBe(netWorth(state, 1) + 100);
		expect(validateGameState(accepted.state)).toEqual(accepted.state);
	});

	it("recalculates pair rent and Galaxy ownership from transferred holdings", () => {
		const state = fixture();
		const pairOffer = offerTrade(
			state,
			1,
			[{ kind: "sector", space: 1 }],
			[{ kind: "credits", amount: 25 }],
		).state;
		const pairAccepted = acceptTrade(pairOffer).state;
		expect(ownsPair(pairAccepted.holdings, 1)).toBe(true);
		expect(rentFor(pairAccepted.holdings, 1)).toBe(4);
		const galaxyState = give(state, 3, 0, 0, true);
		const galaxyOffer = offerTrade(
			galaxyState,
			1,
			[{ kind: "sector", space: 3 }],
			[{ kind: "credits", amount: 25 }],
		).state;
		const galaxyAccepted = acceptTrade(galaxyOffer).state;
		expect(galaxyAccepted.holdings[3]).toMatchObject({ ownerId: 1, mortgaged: true });
		expect(ownedGalaxyCount(galaxyAccepted.holdings, 0)).toBe(0);
		expect(ownedGalaxyCount(galaxyAccepted.holdings, 1)).toBe(1);
	});

	it("rejects self, empty, duplicate, unaffordable, upgraded, and bankrupt offers", () => {
		const state = fixture();
		const sector = { kind: "sector", space: 1 } as const;
		const credits = { kind: "credits", amount: 100 } as const;
		expect(() => offerTrade(state, 0, [credits], [sector])).toThrow("Self-trades");
		expect(() => offerTrade(state, 1, [], [sector])).toThrow("empty");
		expect(() => offerTrade(state, 1, [credits, credits], [sector])).toThrow("one credit");
		expect(() => offerTrade(state, 1, [{ kind: "credits", amount: 9_999 }], [sector])).toThrow(
			"exceed",
		);
		expect(() => offerTrade(state, 1, [sector, sector], [credits])).toThrow("Duplicate");
		const upgraded = give(state, 1, 0, 1);
		expect(() => offerTrade(upgraded, 1, [sector], [credits])).toThrow("Upgraded");
		const bankrupt: GameState = {
			...state,
			players: state.players.map((player) =>
				player.id === 1 ? { ...player, active: false, bankrupt: true } : player,
			),
		};
		expect(() => offerTrade(bankrupt, 1, [credits], [sector])).toThrow("active");
		expect(validateTradeAssets(state.players, state.holdings, 0, 1, [sector], [sector])).toContain(
			"both sides",
		);
	});

	it("rejects malformed assets before they can enter or complete a trade", () => {
		const state = fixture();
		const sector = { kind: "sector", space: 1 } as const;
		for (const amount of [0, -100, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
			expect(() => offerTrade(state, 1, [{ kind: "credits", amount }], [sector])).toThrow(
				"Invalid trade asset",
			);
		}
		const unknown = { kind: "unknown" } as unknown as TradeAsset;
		expect(validateTradeAssets(state.players, state.holdings, 0, 1, [unknown], [sector])).toBe(
			"Invalid trade asset",
		);
		const pending = proposal(state);
		const malformed = {
			...pending,
			resolution: { ...pending.resolution, give: [{ kind: "credits", amount: -1 }] },
		} as unknown as GameState;
		expect(() => acceptTrade(malformed)).toThrow("Invalid trade asset");
	});

	it("rejects stale acceptance and decline restores the original phase without mutations", () => {
		const state = fixture();
		const pending = proposal(state);
		const stale: GameState = {
			...pending,
			holdings: {
				...pending.holdings,
				1: { status: "owned", ownerId: 1, kind: "property", tier: 0, mortgaged: false },
			},
		};
		expect(() => acceptTrade(stale)).toThrow("ownership");
		const declined = declineTrade(pending);
		expect(declined.state.phase).toBe("roll");
		expect(declined.state.players).toEqual(state.players);
		expect(declined.state.holdings).toEqual(state.holdings);
		expect(declined.events.map((event) => event.type)).toEqual(["trade-declined"]);
	});

	it("lets a deterministic AI recipient accept fair value and reject a lopsided proposal", () => {
		let state = createGame(
			2,
			{
				players: [
					defaultPlayerSetup(0),
					{ ...defaultPlayerSetup(1), controller: { type: "ai", profile: "conservative" } },
				],
				modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
			},
			() => 0.5,
		);
		state = give(state, 1, 1);
		state = give(state, 2, 0);
		const fair = offerTrade(
			state,
			1,
			[{ kind: "credits", amount: 500 }],
			[{ kind: "sector", space: 1 }],
		).state;
		expect(chooseAiAction(fair)).toEqual({ type: "trade-accept" });
		const accepted = applyAiAction(fair, { type: "trade-accept" }).state;
		expect(accepted.holdings[1]).toMatchObject({ ownerId: 0 });
		const lopsided = offerTrade(
			state,
			1,
			[{ kind: "sector", space: 2 }],
			[{ kind: "credits", amount: 1_000 }],
		).state;
		expect(chooseAiAction(lopsided)).toEqual({ type: "trade-decline" });
	});

	it("authorizes the Human recipient rather than the AI proposer", () => {
		let state = createGame(
			2,
			{
				players: [
					{ ...defaultPlayerSetup(0), controller: { type: "ai", profile: "aggressive" } },
					defaultPlayerSetup(1),
				],
				modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
			},
			() => 0.5,
		);
		state = give(state, 1, 0);
		const pending = offerTrade(
			state,
			1,
			[{ kind: "sector", space: 1 }],
			[{ kind: "credits", amount: 100 }],
		).state;
		expect(chooseAiAction(pending)).toBeNull();
		expect(() => applyAiAction(pending, { type: "trade-accept" })).toThrow("decision player");
		expect(acceptTrade(pending).state.holdings[1]).toMatchObject({ ownerId: 1 });
	});
});
