import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import type { LandingInfo } from "$lib/engine/types";
import { parsePendingAuction, parsePendingTrade } from "./pendingMarket";
import {
	clearSave,
	LEGACY_SAVE_KEY,
	loadSave,
	parseSave,
	SAVE_KEY,
	SAVE_VERSION,
	type StorageLike,
	saveSave,
	serializeSave,
} from "./persistence";

class FakeStorage implements StorageLike {
	data = new Map<string, string>();
	readonly = false;
	getItem(key: string): string | null {
		if (this.readonly) throw new Error("storage boom");
		return this.data.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		if (this.readonly) throw new Error("quota");
		this.data.set(key, value);
	}
	removeItem(key: string): void {
		if (this.readonly) throw new Error("storage boom");
		this.data.delete(key);
	}
}

const buyAction: LandingInfo = { kind: "buy", spaceIndex: 1, price: 60 };

describe("persistence round-trip", () => {
	it("serializes and restores a settled mid-turn state verbatim", () => {
		const game = createGame(2);
		const storage = new FakeStorage();
		saveSave(storage, game, buyAction as never, null, "plasma-bloom");
		const loaded = loadSave(storage);
		expect(loaded?.version).toBe(SAVE_VERSION);
		expect(loaded?.game.players).toEqual(game.players);
		expect(loaded?.game.decks).toEqual(game.decks);
		expect(loaded?.pendingAction).toEqual(buyAction);
		expect(loaded?.pendingCardId).toBe("plasma-bloom");
		expect(loaded?.pendingDebt).toBeNull();
	});

	it("restores a valid pendingDebt that agrees with engine rent", () => {
		const game = {
			...createGame(2),
			properties: { 1: { ownerId: 1, tier: 0, mortgaged: false } },
		};
		const raw = JSON.stringify({
			version: SAVE_VERSION,
			game,
			pendingAction: null,
			pendingDebt: { spaceIndex: 1, ownerId: 1, amount: 2 },
			pendingCardId: null,
		});
		expect(parseSave(raw)?.pendingDebt).toEqual({ spaceIndex: 1, ownerId: 1, amount: 2 });
	});

	it("clears the stored save explicitly", () => {
		const storage = new FakeStorage();
		saveSave(storage, createGame(2), null, null, null);
		expect(storage.getItem(SAVE_KEY)).not.toBeNull();
		clearSave(storage);
		expect(loadSave(storage)).toBeNull();
	});
});

const LEGACY_V1_FIXTURE = JSON.stringify({
	version: 1,
	game: {
		players: [
			{
				id: 0,
				name: "Nova",
				color: "#22d3ee",
				icon: "rocket",
				position: 2,
				credits: 1420,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				heldCards: [],
			},
			{
				id: 1,
				name: "Vega",
				color: "#f472b6",
				icon: "satellite",
				position: 0,
				credits: 1500,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				heldCards: [],
			},
		],
		currentPlayerIndex: 0,
		dice: null,
		properties: { 2: { ownerId: 0, tier: 0, mortgaged: false } },
		decks: {
			anomaly: { draw: ["plasma-bloom"], discard: [] },
			transmission: { draw: ["mining-dividend"], discard: [] },
		},
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		round: 1,
	},
	pendingAction: { kind: "buy", spaceIndex: 1, price: 60 },
	pendingDebt: null,
	pendingCardId: null,
});

describe("v1 -> v3 migration", () => {
	it("migrates a legacy v1 fixture losslessly, defaulting seats to Human", () => {
		const loaded = parseSave(LEGACY_V1_FIXTURE);
		expect(loaded?.version).toBe(3);
		expect(loaded?.pendingAuction).toBeNull();
		expect(loaded?.pendingTrade).toBeNull();
		expect(loaded?.game.players.map((p) => [p.controller, p.aiProfile])).toEqual([
			["human", null],
			["human", null],
		]);
		expect(loaded?.game.players[0]).toMatchObject({ position: 2, credits: 1420 });
		expect(loaded?.game.properties).toEqual({ 2: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(loaded?.pendingAction).toEqual({ kind: "buy", spaceIndex: 1, price: 60 });
	});

	it("loadSave reads the legacy key, returns v3, and removes the legacy key", () => {
		const storage = new FakeStorage();
		storage.setItem(LEGACY_SAVE_KEY, LEGACY_V1_FIXTURE);
		const loaded = loadSave(storage);
		expect(loaded?.version).toBe(3);
		expect(loaded?.game.players[0]?.controller).toBe("human");
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
	});

	it("prefers a valid v3 and still clears a stale legacy key", () => {
		const storage = new FakeStorage();
		saveSave(storage, createGame(2), null, null, null);
		storage.setItem(LEGACY_SAVE_KEY, LEGACY_V1_FIXTURE);
		const loaded = loadSave(storage);
		expect(loaded?.game.players[0]?.position).toBe(0);
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
	});

	it("falls back to legacy when v3 is corrupt", () => {
		const storage = new FakeStorage();
		storage.setItem(SAVE_KEY, "{corrupt");
		storage.setItem(LEGACY_SAVE_KEY, LEGACY_V1_FIXTURE);
		const loaded = loadSave(storage);
		expect(loaded?.game.players[0]?.credits).toBe(1420);
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
	});

	it("preserves AI seats in v3 and rejects invalid v3 seat metadata", () => {
		const game = createGame(2, undefined, {
			players: [
				{
					name: "Bot",
					color: "#22d3ee",
					icon: "rocket",
					controller: "ai",
					aiProfile: "aggressive",
				},
				{
					name: "Human",
					color: "#f472b6",
					icon: "satellite",
					controller: "human",
					aiProfile: null,
				},
			],
		});
		const loaded = parseSave(serializeSave(game, null, null, null));
		expect(loaded?.game.players[0]).toMatchObject({ controller: "ai", aiProfile: "aggressive" });
		const bad = JSON.parse(serializeSave(game, null, null, null)) as Record<string, unknown>;
		const badPlayers = (bad.game as { players: Record<string, unknown>[] }).players;
		if (badPlayers[0]) badPlayers[0].aiProfile = "reckless";
		expect(parseSave(JSON.stringify(bad))).toBeNull();
		const humanWithProfile = JSON.parse(serializeSave(game, null, null, null)) as Record<
			string,
			unknown
		>;
		const hpPlayers = (humanWithProfile.game as { players: Record<string, unknown>[] }).players;
		if (hpPlayers[1]) hpPlayers[1].aiProfile = "aggressive";
		expect(parseSave(JSON.stringify(humanWithProfile))).toBeNull();
	});

	it("clearSave removes all three keys", () => {
		const storage = new FakeStorage();
		storage.setItem(SAVE_KEY, "x");
		storage.setItem("x-space:save:v2", "z");
		storage.setItem(LEGACY_SAVE_KEY, "y");
		clearSave(storage);
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
	});
});

const LEGACY_V2_FIXTURE = JSON.stringify({
	version: 2,
	game: {
		players: [
			{
				id: 0,
				name: "Nova",
				color: "#22d3ee",
				icon: "rocket",
				controller: "human",
				aiProfile: null,
				position: 5,
				credits: 1400,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				heldCards: [],
			},
			{
				id: 1,
				name: "Bot",
				color: "#f472b6",
				icon: "satellite",
				controller: "ai",
				aiProfile: "aggressive",
				position: 0,
				credits: 1500,
				inBlackHole: false,
				blackHoleTurns: 0,
				bankrupt: false,
				heldCards: [],
			},
		],
		currentPlayerIndex: 0,
		dice: null,
		properties: { 5: { ownerId: 0, tier: 0, mortgaged: false } },
		decks: {
			anomaly: { draw: ["plasma-bloom"], discard: [] },
			transmission: { draw: ["mining-dividend"], discard: [] },
		},
		modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		round: 2,
	},
	pendingAction: null,
	pendingDebt: null,
	pendingCardId: null,
});

describe("v2 -> v3 migration", () => {
	it("migrates a v2 fixture losslessly, preserving AI seats", () => {
		const loaded = parseSave(LEGACY_V2_FIXTURE);
		expect(loaded?.version).toBe(3);
		expect(loaded?.game.players[1]).toMatchObject({ controller: "ai", aiProfile: "aggressive" });
		expect(loaded?.game.players[0]).toMatchObject({ position: 5, credits: 1400 });
		expect(loaded?.game.properties).toEqual({ 5: { ownerId: 0, tier: 0, mortgaged: false } });
		expect(loaded?.pendingAuction).toBeNull();
		expect(loaded?.pendingTrade).toBeNull();
	});

	it("loadSave falls back from corrupt v3 to a valid v2", () => {
		const storage = new FakeStorage();
		storage.setItem(SAVE_KEY, "{corrupt");
		storage.setItem("x-space:save:v2", LEGACY_V2_FIXTURE);
		const loaded = loadSave(storage);
		expect(loaded?.version).toBe(3);
		expect(loaded?.game.players[0]?.credits).toBe(1400);
	});

	it("round-trips a pending auction and a pending trade", () => {
		const game = createGame(2);
		const auction = {
			spaceIndex: 1,
			listPrice: 60,
			currentBid: 6,
			highBidderId: 1,
			participants: [1, 0],
			// Player 1 just bid, so bidding advances to index 1 (player 0).
			currentBidderIndex: 1,
			dropped: [] as number[],
			originatingPlayerId: 0,
		};
		const saved = serializeSave(game, null, null, null, auction, null);
		expect(parseSave(saved)?.pendingAuction).toEqual(auction);
		const tradeGame = {
			...game,
			properties: { 1: { ownerId: 0, tier: 0 as const, mortgaged: false } },
		};
		const trade = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { credits: 0, spaces: [1], thrusters: 0 },
			recipientGives: { credits: 60, spaces: [], thrusters: 0 },
		};
		expect(
			parseSave(serializeSave(tradeGame, null, null, null, null, trade))?.pendingTrade,
		).toEqual(trade);
	});

	it("rejects auctions where the current bidder is the high bidder, or that are terminal", () => {
		const game = createGame(2);
		const base = {
			spaceIndex: 1,
			listPrice: 60,
			currentBid: 6,
			highBidderId: 1 as number | null,
			participants: [1, 0],
			dropped: [] as number[],
			originatingPlayerId: 0,
		};
		// Index 0 = player 1 (the high bidder): bid and drop both reject.
		// Terminal auctions close synchronously in Market, so a saved one is corrupt.
		const invalid = [
			{ ...base, currentBidderIndex: 0 },
			{ ...base, currentBid: 0, highBidderId: null, currentBidderIndex: 0, dropped: [0] },
		];
		for (const auction of invalid) {
			expect(parsePendingAuction(auction, game)).toBeUndefined();
			expect(parseSave(serializeSave(game, null, null, null, auction, null))).toBeNull();
		}
	});

	it("rejects out-of-range pending trade spaces without throwing, falling back in loadSave", () => {
		const tradeGame = {
			...createGame(2),
			properties: { 1: { ownerId: 0, tier: 0 as const, mortgaged: false } },
		};
		const corrupt = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { credits: 0, spaces: [999], thrusters: 0 },
			recipientGives: { credits: 60, spaces: [], thrusters: 0 },
		};
		const saved = serializeSave(tradeGame, null, null, null, null, corrupt as never);
		expect(() => parsePendingTrade(corrupt, tradeGame)).not.toThrow();
		expect(parsePendingTrade(corrupt, tradeGame)).toBeUndefined();
		expect(() => parseSave(saved)).not.toThrow();
		expect(parseSave(saved)).toBeNull();
		const storage = new FakeStorage();
		storage.setItem(SAVE_KEY, saved);
		storage.setItem(LEGACY_SAVE_KEY, LEGACY_V1_FIXTURE);
		expect(loadSave(storage)?.game.players[0]?.credits).toBe(1420);
		expect(storage.getItem(LEGACY_SAVE_KEY)).toBeNull();
	});

	it("rejects pending auctions for owned spaces and co-present pending states", () => {
		const owned = { 1: { ownerId: 0, tier: 0 as const, mortgaged: false } };
		const auction = {
			spaceIndex: 1,
			listPrice: 60,
			currentBid: 0,
			highBidderId: null,
			participants: [1, 0],
			currentBidderIndex: 0,
			dropped: [] as number[],
			originatingPlayerId: 0,
		};
		const saveWith = (game: ReturnType<typeof createGame>, action: never) =>
			serializeSave(game, action, null, null, auction, null);
		expect(parseSave(saveWith({ ...createGame(2), properties: owned }, null as never))).toBeNull();
		expect(
			parseSave(saveWith(createGame(2), { kind: "buy", spaceIndex: 1, price: 60 } as never)),
		).toBeNull();
	});
});

describe("persistence rejection", () => {
	it("rejects corrupt JSON and version mismatches, removing the key", () => {
		const storage = new FakeStorage();
		storage.setItem(SAVE_KEY, "{not json");
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();

		const wrongVersion = serializeSave(createGame(2), null, null, null).replace(
			`"version":${SAVE_VERSION}`,
			'"version":99',
		);
		expect(parseSave(wrongVersion)).toBeNull();
	});

	it("rejects truncated games, bad players, and unknown card ids in decks", () => {
		const game = createGame(2) as unknown as Record<string, unknown>;
		const truncated = { ...game, players: (game.players as unknown[]).slice(0, 1) };
		expect(
			parseSave(
				JSON.stringify({
					version: SAVE_VERSION,
					game: truncated,
					pendingAction: null,
					pendingDebt: null,
					pendingCardId: null,
				}),
			),
		).toBeNull();

		const badDeck = createGame(2);
		badDeck.decks.anomaly.draw = ["not-a-card"];
		expect(parseSave(serializeSave(badDeck, null, null, null))).toBeNull();
	});

	it("rejects rent/card pendingActions that would strand the turn", () => {
		const game = createGame(2);
		for (const action of [
			{ kind: "rent", spaceIndex: 1, ownerId: 1, amount: 2 },
			{ kind: "card", spaceIndex: 4, deck: "anomaly" },
			{ kind: "buy", spaceIndex: 1, price: 999 },
		]) {
			expect(parseSave(serializeSave(game, action as never, null, null))).toBeNull();
		}
	});

	it("rejects a pendingDebt whose amount disagrees with calculateRent", () => {
		const game = {
			...createGame(2),
			properties: { 1: { ownerId: 1, tier: 0, mortgaged: false } },
		};
		const raw = JSON.stringify({
			version: SAVE_VERSION,
			game,
			pendingAction: null,
			pendingDebt: { spaceIndex: 1, ownerId: 1, amount: 999 },
			pendingCardId: null,
		});
		expect(parseSave(raw)).toBeNull();
	});

	it("drops only an unknown pendingCardId, keeping the match resumable", () => {
		expect(
			parseSave(serializeSave(createGame(2), null, null, "ghost-card"))?.pendingCardId,
		).toBeNull();
	});

	it("never offers a finished match for resume", () => {
		const game = createGame(2);
		game.players[1] = { ...game.players[1], bankrupt: true };
		expect(parseSave(serializeSave(game, null, null, null))).toBeNull();
	});

	it("swallows storage failures on load and save", () => {
		const storage = new FakeStorage();
		storage.readonly = true;
		expect(() => loadSave(storage)).not.toThrow();
		expect(() => saveSave(storage, createGame(2), null, null, null)).not.toThrow();
		expect(loadSave(storage)).toBeNull();
	});
});
