import { describe, expect, it } from "vitest";
import { chooseAiAction } from "./ai";
import { beginAuction } from "./auction";
import { resolveCard } from "./card-actions";
import { calculateRent, ownsColorPair, playerNetWorth } from "./economy";
import {
	acceptTrade,
	bidAuction,
	createGame,
	declineTrade,
	dropAuction,
	passPurchase,
	proposeTrade,
	rollDiceAndMove,
} from "./game";
import { actingPlayer } from "./state";
import type {
	AssetTier,
	GameState,
	PlayerCount,
	PlayerSetup,
	TradeOffer,
	TradeSide,
} from "./types";
import { assertGameState } from "./validation";

const noAssets: TradeSide = { credits: 0, spaceIndexes: [], escapeThrusters: 0 };

function purchaseState(count: PlayerCount = 2): GameState {
	return rollDiceAndMove(createGame(count), [1, 1]);
}

function own(
	state: GameState,
	spaceIndex: number,
	ownerId: number,
	tier: AssetTier = 0,
): GameState {
	return {
		...state,
		assets: state.assets.map((asset) =>
			asset.spaceIndex === spaceIndex ? { ...asset, ownerId, tier, mortgaged: false } : asset,
		),
	};
}

function credits(state: GameState, playerId: number, amount: number): GameState {
	return {
		...state,
		players: state.players.map((player) =>
			player.id === playerId ? { ...player, credits: amount } : player,
		),
	};
}

function offer(
	proposerSide: Partial<TradeSide> = {},
	recipientSide: Partial<TradeSide> = {},
): TradeOffer {
	return {
		proposerId: 0,
		recipientId: 1,
		proposerSide: { ...noAssets, ...proposerSide },
		recipientSide: { ...noAssets, ...recipientSide },
	};
}

function aiPlayers(profile: "conservative" | "aggressive" = "aggressive"): readonly PlayerSetup[] {
	return [
		{ name: "Human", color: "cyan", icon: "rocket", controller: "human" },
		{ name: "AI", color: "amber", icon: "satellite", controller: "ai", aiProfile: profile },
	];
}

function withThruster(state: GameState, playerId: number): GameState {
	const deck = state.decks["subspace-transmission"];
	return {
		...state,
		players: state.players.map((player) =>
			player.id === playerId
				? { ...player, heldCards: [...player.heldCards, "escape-thrusters"] }
				: player,
		),
		decks: {
			...state.decks,
			"subspace-transmission": {
				...deck,
				draw: deck.draw.filter((card) => card !== "escape-thrusters"),
				discard: deck.discard.filter((card) => card !== "escape-thrusters"),
			},
		},
	};
}

describe("orbital auctions", () => {
	it("awards a sole bidder and safely leaves an all-pass asset unowned", () => {
		const passed = passPurchase(purchaseState());
		expect(passed.phase).toMatchObject({ status: "auction", actorId: 1, highestBid: 0 });
		const won = bidAuction(passed, 10);
		expect(won.phase.status).toBe("awaiting-end");
		expect(won.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(1);
		expect(won.players[1].credits).toBe(1490);
		assertGameState(won);

		const unowned = dropAuction(passed);
		expect(unowned.phase.status).toBe("awaiting-end");
		expect(unowned.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBeNull();
		expect(unowned.players[1].credits).toBe(1500);
		assertGameState(unowned);
	});

	it("advances around active bidders and skips insolvent players", () => {
		let state = passPurchase(purchaseState(3));
		expect(state.phase).toMatchObject({ bidders: [1, 2], actorId: 1 });
		state = bidAuction(state, 10);
		expect(state.phase).toMatchObject({ status: "auction", actorId: 2, bidderId: 1 });
		state = dropAuction(state);
		expect(state.phase.status).toBe("awaiting-end");
		expect(state.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(1);

		let insolvent = createGame(3);
		insolvent = credits(insolvent, 1, 0);
		insolvent = passPurchase(rollDiceAndMove(insolvent, [1, 1]));
		expect(insolvent.phase).toMatchObject({ bidders: [2], actorId: 2 });
		const won = bidAuction(insolvent, 10);
		expect(won.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(2);
	});

	it("drops bidders who cannot afford a later increment", () => {
		let state = passPurchase(purchaseState(4));
		state = credits(state, 2, 10);
		state = bidAuction(state, 10);
		expect(state.phase).toMatchObject({
			status: "auction",
			actorId: 3,
			bidderId: 1,
			highestBid: 10,
			dropped: [2],
		});
		assertGameState(state);
	});

	it("starts an auction directly when the landing player cannot afford list price", () => {
		let state = createGame(2);
		state = credits(state, 0, 0);
		const landed = rollDiceAndMove(state, [1, 1]);
		expect(landed.phase).toMatchObject({ status: "auction", spaceIndex: 2 });
		expect(() => bidAuction(landed, 1501)).toThrow(/Bid must be/);
	});

	it("opens an auction after card movement to an unaffordable unowned asset", () => {
		const state = credits(createGame(2), 0, 0);
		const drawn = rollDiceAndMove(state, [2, 2], () => 0, "hyperjump");
		expect(drawn.phase).toMatchObject({ status: "card", cardId: "hyperjump" });
		const landed = resolveCard(drawn);
		expect(landed.phase).toMatchObject({ status: "auction", spaceIndex: 27 });
		expect(landed.players[0].position).toBe(27);
		assertGameState(landed);
	});

	it("rejects a highest bidder who is not an auction participant", () => {
		const passed = passPurchase(purchaseState());
		if (passed.phase.status !== "auction") throw new Error("Expected an auction");
		const tampered: GameState = {
			...passed,
			phase: { ...passed.phase, bidderId: 0, highestBid: 10 },
		};
		expect(() => assertGameState(tampered)).toThrow(/highest bidder/);
		expect(() => dropAuction(tampered)).toThrow(/highest bidder/);
	});

	it("rejects incomplete bidder rings and out-of-turn opening actors", () => {
		const passed = passPurchase(purchaseState(3));
		if (passed.phase.status !== "auction") throw new Error("Expected an auction");
		const incomplete: GameState = {
			...passed,
			phase: { ...passed.phase, bidders: [1], actorId: 1 },
		};
		expect(() => assertGameState(incomplete)).toThrow(/bidder ring/);
		expect(() => bidAuction(incomplete, 10)).toThrow(/bidder ring/);

		const outOfTurn: GameState = {
			...passed,
			phase: { ...passed.phase, actorId: 2 },
		};
		expect(() => assertGameState(outOfTurn)).toThrow(/opening bidder/);
		expect(() => bidAuction(outOfTurn, 10)).toThrow(/opening bidder/);
	});

	it("rejects non-canonical continuation actors and opening drops", () => {
		let continued = passPurchase(purchaseState(4));
		continued = bidAuction(continued, 10);
		if (continued.phase.status !== "auction") throw new Error("Expected an active auction");
		const outOfTurn: GameState = {
			...continued,
			phase: { ...continued.phase, actorId: 3 },
		};
		expect(() => assertGameState(outOfTurn)).toThrow(/actor/);
		expect(() => bidAuction(outOfTurn, 20)).toThrow(/actor/);

		const opened = passPurchase(purchaseState(3));
		if (opened.phase.status !== "auction") throw new Error("Expected an opening auction");
		const injectedDrop: GameState = {
			...opened,
			phase: { ...opened.phase, dropped: [2] },
		};
		expect(() => assertGameState(injectedDrop)).toThrow(/opening bidder/);
		expect(() => bidAuction(injectedDrop, 10)).toThrow(/opening bidder/);
	});

	it("allows the opening bidder to drop before another bidder acts", () => {
		const dropped = dropAuction(passPurchase(purchaseState(3)));
		expect(dropped.phase).toMatchObject({
			status: "auction",
			actorId: 2,
			bidderId: null,
			dropped: [1],
		});
		assertGameState(dropped);
		const won = bidAuction(dropped, 10);
		expect(won.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(2);
	});

	it("uses player IDs instead of seat indexes for auction actors and winners", () => {
		let state = createGame(3);
		const ids = [10, 20, 30];
		state = {
			...state,
			players: state.players.map((player, index) => ({ ...player, id: ids[index] ?? player.id })),
		};
		state = passPurchase(rollDiceAndMove(state, [1, 1]));
		expect(state.phase).toMatchObject({ bidders: [20, 30], actorId: 20 });
		expect(actingPlayer(state).id).toBe(20);
		state = bidAuction(state, 10);
		expect(state.phase).toMatchObject({ actorId: 30, bidderId: 20 });
		state = dropAuction(state);
		expect(state.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(20);
		assertGameState(state);
	});

	it("does not reopen an auction after it has settled", () => {
		const settled = dropAuction(passPurchase(purchaseState()));
		expect(settled.phase.status).toBe("awaiting-end");
		if (settled.phase.status !== "awaiting-end") return;
		const { dice } = settled.phase;
		expect(() => beginAuction(settled, dice, 2)).toThrow(/purchase transition/);
		const waiting = createGame(2);
		const waitingAtAsset: GameState = {
			...waiting,
			players: waiting.players.map((player, index) =>
				index === 0 ? { ...player, position: 2 } : player,
			),
		};
		expect(() => beginAuction(waitingAtAsset, [1, 1], 2)).toThrow(/purchase transition/);
	});

	it("keeps deterministic AI bids within cash and profile reserves", () => {
		let aggressive = createGame(2, { players: aiPlayers("aggressive") });
		aggressive = credits(aggressive, 1, 15);
		const aggressiveAuction = passPurchase(rollDiceAndMove(aggressive, [1, 1]));
		expect(chooseAiAction(aggressiveAuction)).toEqual({ kind: "auction-bid", amount: 10 });
		const won = bidAuction(aggressiveAuction, 10);
		expect(won.players[1].credits).toBe(5);

		let conservative = createGame(2, { players: aiPlayers("conservative") });
		conservative = credits(conservative, 1, 15);
		const conservativeAuction = passPurchase(rollDiceAndMove(conservative, [1, 1]));
		expect(chooseAiAction(conservativeAuction)).toEqual({ kind: "auction-drop" });
		expect(
			dropAuction(conservativeAuction).assets.find((asset) => asset.spaceIndex === 2)?.ownerId,
		).toBeNull();
	});
});

describe("direct asset trading", () => {
	it("atomically transfers credits and assets and recalculates pair rent and net worth", () => {
		let state = own(createGame(2), 1, 0);
		state = own(state, 2, 1);
		const beforeWorth = playerNetWorth(state, 0);
		const pending = proposeTrade(
			state,
			offer(
				{ credits: 100, spaceIndexes: [], escapeThrusters: 0 },
				{ credits: 0, spaceIndexes: [2], escapeThrusters: 0 },
			),
		);
		expect(pending.phase.status).toBe("trade");
		const accepted = acceptTrade(pending);
		expect(accepted.phase.status).toBe("awaiting-roll");
		expect(accepted.assets.find((asset) => asset.spaceIndex === 2)?.ownerId).toBe(0);
		expect(accepted.players[0].credits).toBe(1400);
		expect(accepted.players[1].credits).toBe(1600);
		expect(ownsColorPair(accepted, 0, "inner-rock")).toBe(true);
		expect(calculateRent(accepted, 1)).toBe(8);
		expect(playerNetWorth(accepted, 0)).toBe(beforeWorth - 40);
		assertGameState(accepted);
	});

	it("declines without changing ownership or balances", () => {
		const state = own(createGame(2), 1, 0);
		const pending = proposeTrade(state, offer({ credits: 100 }));
		const declined = declineTrade(pending);
		expect(declined.phase.status).toBe("awaiting-roll");
		expect(declined.players).toEqual(state.players);
		expect(declined.assets).toEqual(state.assets);
	});

	it("transfers Escape Thrusters without duplicating deck cards", () => {
		const state = withThruster(createGame(2), 0);
		const pending = proposeTrade(
			state,
			offer(
				{ credits: 0, spaceIndexes: [], escapeThrusters: 1 },
				{ credits: 50, spaceIndexes: [], escapeThrusters: 0 },
			),
		);
		const accepted = acceptTrade(pending);
		expect(accepted.players[0].heldCards).not.toContain("escape-thrusters");
		expect(accepted.players[1].heldCards).toContain("escape-thrusters");
		expect(accepted.players[1].credits).toBe(1450);
		assertGameState(accepted);
	});

	it("rejects empty, self, excess-credit, upgraded, bankrupt, and AI↔AI offers", () => {
		const state = own(createGame(2), 1, 0);
		expect(() => proposeTrade(state, offer())).toThrow(/empty/);
		expect(() => proposeTrade(state, { ...offer({ credits: 1 }), recipientId: 0 })).toThrow(
			/distinct/,
		);
		expect(() => proposeTrade(state, offer({ credits: 9999 }))).toThrow(/resources/);
		const upgraded = own(state, 1, 0, 1);
		expect(() => proposeTrade(upgraded, offer({ spaceIndexes: [1] }))).toThrow(/un-upgraded/);
		const bankrupt = {
			...state,
			players: state.players.map((player) =>
				player.id === 1 ? { ...player, bankrupt: true } : player,
			),
		};
		expect(() => proposeTrade(bankrupt, offer({ credits: 1 }))).toThrow(/distinct/);
		const aiGame = createGame(2, {
			players: [
				{ name: "AI 1", color: "cyan", icon: "rocket", controller: "ai", aiProfile: "aggressive" },
				{
					name: "AI 2",
					color: "amber",
					icon: "satellite",
					controller: "ai",
					aiProfile: "aggressive",
				},
			],
		});
		expect(() => proposeTrade(aiGame, offer({ credits: 1 }))).toThrow(/Human\/AI/);
		const aiProposer = createGame(2, {
			players: [
				{ name: "AI 1", color: "cyan", icon: "rocket", controller: "ai", aiProfile: "aggressive" },
				{ name: "Human", color: "amber", icon: "satellite", controller: "human" },
			],
		});
		expect(() => proposeTrade(aiProposer, offer({ credits: 1 }))).toThrow(/Human proposer/);
	});

	it("rejects a trade that would invalidate an existing Starbase", () => {
		let state = own(createGame(2), 1, 0, 4);
		state = own(state, 2, 0);
		expect(() => proposeTrade(state, offer({ spaceIndexes: [2] }, { credits: 1 }))).toThrow(
			/Starbase/,
		);
	});

	it("uses deterministic valuation for Human→AI acceptance and rejection", () => {
		const aiState = own(createGame(2, { players: aiPlayers() }), 1, 1);
		const fair = offer({ credits: 100 }, { spaceIndexes: [1] });
		const fairPending = proposeTrade(aiState, fair);
		expect(chooseAiAction(fairPending)).toEqual({ kind: "accept-trade" });
		expect(acceptTrade(fairPending).players[1].credits).toBe(1600);

		const humanState = own(createGame(2, { players: aiPlayers() }), 1, 0);
		const lopsided = offer({ spaceIndexes: [1] }, { credits: 100 });
		const rejectedPending = proposeTrade(humanState, lopsided);
		expect(chooseAiAction(rejectedPending)).toEqual({ kind: "decline-trade" });
		expect(declineTrade(rejectedPending).phase.status).toBe("awaiting-roll");
	});
});
