import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import { createSeededRng } from "$lib/engine/rng";
import type { GameEvent, GameState } from "$lib/engine/types";
import { LEGACY_V1_SAVE } from "../../../tests/fixtures/legacyV1Save";
import { LEGACY_V2_SAVE } from "../../../tests/fixtures/legacyV2Save";
import { baseState, phaseState } from "../../../tests/fixtures/persistenceFixtures";
import { createSavePayload, parseSave, serializeSave } from "./persistence";
import { configFromState, restoreSession } from "./restore";

const LEGACY_V1_RAW = JSON.stringify(LEGACY_V1_SAVE);
const LEGACY_V2_RAW = JSON.stringify(LEGACY_V2_SAVE);

describe("v1/v2 → v3 save migration", () => {
	it("migrates the concrete legacy v1 fixture losslessly with human seats", () => {
		const parsed = parseSave(LEGACY_V1_RAW);
		expect(parsed).not.toBeNull();
		if (!parsed) return;
		expect(parsed.schemaVersion).toBe(3);
		expect(parsed.state.pendingAuction).toBeNull();
		expect(parsed.state.pendingTrade).toBeNull();
		expect(parsed.savedAt).toBe(1735689600000);
		expect(parsed.state.round).toBe(4);
		expect(parsed.state.phase).toBe("awaiting-end-turn");
		expect(parsed.state.currentPlayerIndex).toBe(0);
		expect(parsed.state.players.map((player) => player.name)).toEqual(["Player 1", "Player 2"]);
		expect(parsed.state.players.map((player) => player.credits)).toEqual([640, 980]);
		expect(parsed.state.players.map((player) => player.position)).toEqual([9, 13]);
		expect(parsed.state.players.map((player) => player.controller)).toEqual(["human", "human"]);
		expect(parsed.state.players.map((player) => player.aiProfile)).toEqual([null, null]);
		expect(parsed.state.ownership[1]).toEqual({ ownerId: 0, level: 1, mortgaged: false });
		expect(parsed.state.ownership[5]).toEqual({ ownerId: 1, level: 0, mortgaged: false });
		expect(parsed.lastConfig).toEqual({
			count: 2,
			players: [
				{
					name: "Player 1",
					color: "sky",
					icon: "rocket",
					controller: "human",
					aiProfile: null,
				},
				{
					name: "Player 2",
					color: "rose",
					icon: "satellite",
					controller: "human",
					aiProfile: null,
				},
			],
			modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
		});
		expect(parsed.log.map((entry) => entry.text)).toEqual([
			"Mission launched — 2 commanders at Earth.",
			"Commander 1 claims Mercury for 60 CR.",
		]);
		// Migrating and restoring keeps the exact board progress and config.
		const restored = restoreSession(parsed);
		expect(restored.state).toEqual(parsed.state);
		expect(restored.lastConfig).toEqual(configFromState(parsed.state));
		// The migrated payload serializes cleanly as a v3 save from here on.
		expect(parseSave(serializeSave(parsed))).toEqual(parsed);
	});

	it("defaults v1 lastConfig absent seat fields to human without mutating input", () => {
		const raw = JSON.parse(LEGACY_V1_RAW) as Record<string, unknown>;
		const parsed = parseSave(LEGACY_V1_RAW);
		expect(parsed).not.toBeNull();
		expect(raw.schemaVersion).toBe(1);
		const state = raw.state as { players: Record<string, unknown>[] };
		expect(state.players.every((player) => !("controller" in player))).toBe(true);
	});

	it("migrates the concrete legacy v2 fixture losslessly to v3, preserving AI seats", () => {
		const raw = JSON.parse(LEGACY_V2_RAW) as Record<string, unknown>;
		const parsed = parseSave(LEGACY_V2_RAW);
		expect(parsed).not.toBeNull();
		if (!parsed) return;
		expect(parsed.schemaVersion).toBe(3);
		expect(parsed.state.pendingAuction).toBeNull();
		expect(parsed.state.pendingTrade).toBeNull();
		expect(parsed.savedAt).toBe(1735689600000);
		expect(parsed.state.round).toBe(4);
		expect(parsed.state.phase).toBe("awaiting-end-turn");
		expect(parsed.state.players.map((player) => player.credits)).toEqual([640, 980]);
		expect(parsed.state.players.map((player) => [player.controller, player.aiProfile])).toEqual([
			["human", null],
			["ai", "aggressive"],
		]);
		expect(parsed.state.ownership[1]).toEqual({ ownerId: 0, level: 1, mortgaged: false });
		expect(parsed.state.ownership[5]).toEqual({ ownerId: 1, level: 0, mortgaged: false });
		expect(parsed.lastConfig?.players[1]).toMatchObject({
			controller: "ai",
			aiProfile: "aggressive",
		});
		expect(parsed.log).toHaveLength(2);
		// Original v2 payload is untouched by migration.
		expect(raw.schemaVersion).toBe(2);
		expect("pendingAuction" in (raw.state as Record<string, unknown>)).toBe(false);
		expect(parseSave(serializeSave(parsed))).toEqual(parsed);
	});

	it("round-trips actionable v3 pending auction and trade state with assets", () => {
		const base = baseState();
		const decks = {
			...base.decks,
			"subspace-transmission": {
				...base.decks["subspace-transmission"],
				drawPile: base.decks["subspace-transmission"].drawPile.filter(
					(id) => id !== "escape-thrusters",
				),
			},
		};
		const auction: GameState = {
			...base,
			phase: "auction",
			ownership: base.ownership.map((entry, index) =>
				index === 1 ? { ownerId: 0, level: 0, mortgaged: false } : entry,
			),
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
		const auctionParsed = parseSave(
			serializeSave(
				createSavePayload(auction, null, [{ id: 1, text: "auction", tone: "auction" }], 5),
			),
		);
		expect(auctionParsed?.state.pendingAuction).toEqual(auction.pendingAuction);
		expect(auctionParsed?.log[0]?.tone).toBe("auction");

		const trade: GameState = {
			...base,
			phase: "trade-review",
			decks,
			players: base.players.map((player) =>
				player.id === 0 ? { ...player, heldThrusters: ["escape-thrusters"] } : player,
			),
			ownership: base.ownership.map((entry, index) => {
				if (index === 1) return { ownerId: 0, level: 0, mortgaged: false };
				if (index === 3) return { ownerId: 1, level: 0, mortgaged: false };
				return entry;
			}),
			pendingTrade: {
				proposerId: 0,
				recipientId: 1,
				resumePhase: "awaiting-roll",
				offer: {
					creditsFromProposer: 50,
					creditsFromRecipient: 25,
					spacesFromProposer: [1],
					spacesFromRecipient: [3],
					thrusterIdsFromProposer: ["escape-thrusters"],
					thrusterIdsFromRecipient: [],
				},
			},
		};
		const tradeParsed = parseSave(
			serializeSave(createSavePayload(trade, null, [{ id: 1, text: "trade", tone: "trade" }], 6)),
		);
		expect(tradeParsed?.state.pendingTrade).toEqual(trade.pendingTrade);
		expect(tradeParsed?.state.players[0]?.heldThrusters).toEqual(["escape-thrusters"]);
		expect(tradeParsed?.log[0]?.tone).toBe("trade");

		const events: GameEvent[] = [
			{ type: "auction-bid", playerId: 1, spaceIndex: 2, amount: 6 },
			{ type: "auction-drop", playerId: 1, spaceIndex: 2 },
			{ type: "auction-win", playerId: 1, spaceIndex: 2, price: 6 },
			trade.pendingTrade
				? {
						type: "trade",
						proposerId: 0,
						recipientId: 1,
						creditsProposer: 50,
						creditsRecipient: 25,
						spacesProposer: [1],
						spacesRecipient: [3],
						thrustersProposer: ["escape-thrusters"],
						thrustersRecipient: [],
					}
				: (null as never),
			{ type: "trade-declined", proposerId: 0, recipientId: 1 },
		];
		for (const lastEvent of events) {
			const state = { ...base, lastEvent };
			const parsed = parseSave(serializeSave(createSavePayload(state, null, [], 7)));
			expect(parsed?.state.lastEvent, lastEvent.type).toEqual(lastEvent);
		}
	});

	it("round-trips AI seat metadata in state and lastConfig", () => {
		const state = createGame(2, {
			players: [
				{
					name: "Ada",
					color: "sky",
					icon: "rocket",
					controller: "ai",
					aiProfile: "aggressive",
				},
				{
					name: "Grace",
					color: "rose",
					icon: "star",
					controller: "human",
					aiProfile: null,
				},
			],
			rng: createSeededRng(17),
		});
		const config = configFromState(state);
		const parsed = parseSave(serializeSave(createSavePayload(state, config, [], 99)));
		expect(parsed).not.toBeNull();
		expect(parsed?.state.players.map((player) => [player.controller, player.aiProfile])).toEqual([
			["ai", "aggressive"],
			["human", null],
		]);
		expect(parsed?.lastConfig).toEqual(config);
		expect(parsed?.lastConfig?.players[0]?.controller).toBe("ai");
		expect(parsed?.lastConfig?.players[0]?.aiProfile).toBe("aggressive");
	});

	it("rejects malformed v3 pending auction and trade invariants", () => {
		const base = baseState();
		const auction = phaseState("auction").pendingAuction;
		const trade = phaseState("trade-review").pendingTrade;
		const rawWith = (state: unknown) =>
			JSON.stringify(createSavePayload(state as GameState, null, [], 10));
		const invalid: unknown[] = [
			{ ...base, phase: "auction", pendingAuction: null },
			{ ...base, pendingAuction: auction },
			{
				...base,
				phase: "auction",
				pendingAuction: { ...auction, triggerPlayerId: 1, currentBidderId: 1 },
			},
			{
				...base,
				phase: "auction",
				pendingAuction: { ...auction, bidderIds: [1, 0] },
			},
			{
				...base,
				phase: "auction",
				pendingAuction: { ...auction, droppedIds: [0] },
			},
			{
				...base,
				phase: "auction",
				pendingAuction: { ...auction, currentBid: 10, highBidderId: 1 },
			},
			{
				...base,
				phase: "auction",
				pendingAuction: { ...auction, currentBid: 10 },
			},
			{
				...base,
				phase: "auction",
				pendingAuction: {
					...auction,
					currentBid: 10,
					highBidderId: 1,
					currentBidderId: 1,
				},
			},
			{
				...base,
				phase: "auction",
				pendingAuction: { ...auction, minIncrement: 99 },
			},
			{
				...base,
				phase: "auction",
				pendingAuction: {
					...auction,
					currentBid: 2000,
					highBidderId: 1,
				},
			},
			{
				...base,
				phase: "auction",
				ownership: base.ownership.map((entry, index) =>
					index === 2 ? { ownerId: 0, level: 0, mortgaged: false } : entry,
				),
				pendingAuction: auction,
			},
			{ ...base, phase: "trade-review", pendingTrade: null },
			{ ...base, pendingTrade: trade },
			{ ...base, phase: "trade-review", pendingTrade: { ...trade, proposerId: 1 } },
			{
				...base,
				phase: "trade-review",
				pendingTrade: { ...trade, recipientId: 0 },
			},
			{
				...base,
				phase: "trade-review",
				pendingTrade: {
					...trade,
					offer: {
						...trade?.offer,
						creditsFromProposer: 0,
						creditsFromRecipient: 0,
					},
				},
			},
			{
				...base,
				phase: "trade-review",
				pendingTrade: {
					...trade,
					offer: { ...trade?.offer, creditsFromProposer: 99999 },
				},
			},
			{
				...base,
				phase: "trade-review",
				players: base.players.map((player, index) =>
					index === 1 ? { ...player, bankrupt: true, active: false } : player,
				),
				pendingTrade: trade,
			},
		];
		for (const state of invalid) {
			expect(parseSave(rawWith(state)), "invalid v3 pending state").toBeNull();
		}
	});

	it("rejects contradictory or malformed seat metadata in both versions", () => {
		const state = baseState();
		const badPayload = (players: unknown[]) =>
			JSON.stringify({
				...createSavePayload(state, null, [], 5),
				state: { ...state, players },
			});
		const human = state.players[0];
		const ai = state.players[1];
		if (!human || !ai) throw new Error("expected two players");
		expect(
			parseSave(badPayload([{ ...human, controller: "human", aiProfile: "conservative" }, ai])),
		).toBeNull();
		expect(parseSave(badPayload([{ ...human, controller: "ai", aiProfile: null }, ai]))).toBeNull();
		expect(
			parseSave(badPayload([{ ...human, controller: "ai", aiProfile: "unknown" }, ai])),
		).toBeNull();
		expect(
			parseSave(badPayload([{ ...human, controller: "robot", aiProfile: null }, ai])),
		).toBeNull();

		const legacy = JSON.parse(LEGACY_V1_RAW) as Record<string, unknown>;
		const legacyState = legacy.state as { players: Record<string, unknown>[] };
		legacyState.players[0] = { ...legacyState.players[0], controller: "ai", aiProfile: null };
		expect(parseSave(JSON.stringify(legacy))).toBeNull();
		expect(() => parseSave(LEGACY_V1_RAW.slice(0, 120))).not.toThrow();
		expect(parseSave(LEGACY_V1_RAW.slice(0, 120))).toBeNull();
	});
});
