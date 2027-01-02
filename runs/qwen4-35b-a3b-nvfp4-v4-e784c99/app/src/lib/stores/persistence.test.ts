/**
 * Persistence tests — schema v4 round-trips (including the M7 auction
 * block), hand-written v1 and concrete v2/v3 legacy-envelope migrations
 * (lossless; seats default Human, auctions default null), and
 * corrupt/foreign payload rejection.
 */
import { describe, expect, it } from "vitest";
import { DECK_IDS } from "$lib/engine/cards-catalog";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import {
	AI_SPEED_KEY,
	clearSave,
	decodeSave,
	encodeSave,
	GRAPHICS_KEY,
	isGameState,
	loadAiSpeedPref,
	loadGame,
	loadGraphicsPref,
	loadMutePref,
	MUTE_KEY,
	SAVE_VERSION,
	saveGame,
	storeAiSpeedPref,
	storeGraphicsPref,
	storeMutePref,
} from "./persistence";

/** Hand-written v1 envelope (the M2 schema — no decks/modifiers/thrusters). */
function v1Envelope(): string {
	return JSON.stringify({
		v: 1,
		game: {
			players: [
				{
					id: 0,
					name: "VANGUARD-1",
					hull: "vanguard",
					livery: "#4be1ff",
					pos: 0,
					credits: 1500,
					inBlackHole: false,
					blackHoleTurns: 0,
					bankrupt: false,
				},
				{
					id: 1,
					name: "CASSINI-2",
					hull: "cassini",
					livery: "#ffb84d",
					pos: 4,
					credits: 1440,
					inBlackHole: false,
					blackHoleTurns: 0,
					bankrupt: false,
				},
			],
			currentPlayerIndex: 0,
			phase: "rolling",
			lastRoll: null,
			round: 3,
			log: ["Mission start — 2 commanders docked."],
			ownership: { 2: { ownerId: 0, outposts: 1, starbase: false, mortgaged: false } },
			debt: null,
			creditorId: null,
			winnerId: null,
		},
	});
}

/**
 * Concrete legacy v2 envelope: a live GameState stripped of the M6 seat-control
 * fields — exactly the shape v2 wrote. Must migrate losslessly to v3.
 */
function v2Envelope(): string {
	const game = createGame(2);
	const stripped: GameState = {
		...game,
		players: game.players.map((player) => {
			const seat = { ...player } as Record<string, unknown>;
			delete seat.controller;
			delete seat.aiProfile;
			return seat as unknown as GameState["players"][number];
		}),
	};
	return JSON.stringify({ v: 2, game: stripped });
}

/**
 * Concrete legacy v3 envelope: a live GameState stripped of the M7
 * auction field — exactly the shape v3 wrote. Must migrate losslessly
 * to v4 with `auction: null`.
 */
function v3Envelope(): string {
	const game = createGame(2);
	const stripped: Record<string, unknown> = { ...game };
	delete stripped.auction;
	return JSON.stringify({ v: 3, game: stripped });
}

describe("persistence (schema v4)", () => {
	it("round-trips a live GameState", () => {
		const game = createGame(3);
		const decoded = decodeSave(encodeSave(game));
		expect(decoded).toEqual(game);
	});

	it("round-trips a v4 save with AI seats intact", () => {
		const game = createGame(3, {
			seats: [
				{ name: "A", controller: "ai", aiProfile: "aggressive" },
				{ name: "B", controller: "ai" },
				{ name: "C" },
			],
		});
		const decoded = decodeSave(encodeSave(game));
		expect(decoded).toEqual(game);
		expect(decoded?.players[0]?.controller).toBe("ai");
		expect(decoded?.players[0]?.aiProfile).toBe("aggressive");
		expect(decoded?.players[1]?.aiProfile).toBe("conservative");
		expect(decoded?.players[2]?.controller).toBe("human");
		expect(decoded?.players[2]?.aiProfile).toBeNull();
	});

	it("validates decks, modifiers, thrusters, and the card phase", () => {
		const game = createGame(2);
		expect(isGameState(game)).toBe(true);
		expect(
			isGameState({
				...game,
				decks: { anomaly: { draw: ["nope"], discard: [] }, transmission: game.decks.transmission },
			}),
		).toBe(false);
		expect(
			isGameState({ ...game, decks: { ...game.decks, anomaly: { draw: [], discard: [] } } }),
		).toBe(true);
		expect(isGameState({ ...game, pendingCard: "ghost-card" })).toBe(false);
		expect(isGameState({ ...game, pendingCard: DECK_IDS.anomaly[0] })).toBe(true);
		expect(isGameState({ ...game, victoryReason: "byTrivia" })).toBe(false);
		expect(isGameState({ ...game, phase: "awaitingCard" })).toBe(true);
		expect(
			isGameState({
				...game,
				players: game.players.map((p, i) => (i === 0 ? { ...p, escapeThrusters: -1 } : p)),
			}),
		).toBe(false);
	});

	it("round-trips an open auction block (M7)", () => {
		const game = createGame(2);
		const midAuction: GameState = {
			...game,
			phase: "awaitingAuction",
			auction: { tile: 3, currentBid: 20, highBidderId: 0, order: [0, 1], cursor: 1 },
		};
		expect(isGameState(midAuction)).toBe(true);
		const decoded = decodeSave(encodeSave(midAuction));
		expect(decoded?.auction).toEqual(midAuction.auction);
		expect(decoded?.phase).toBe("awaitingAuction");
	});

	it("rejects forged auction payloads and phase/auction cross-fields", () => {
		const game = createGame(2);
		const auction = { tile: 3, currentBid: 20, highBidderId: 0, order: [0, 1], cursor: 1 };
		expect(isGameState({ ...game, phase: "awaitingAuction", auction })).toBe(true);
		// Cross-field: the block exists exactly during awaitingAuction.
		expect(isGameState({ ...game, phase: "awaitingAuction", auction: null })).toBe(false);
		expect(isGameState({ ...game, phase: "rolling", auction })).toBe(false);
		// Forged blocks.
		expect(
			isGameState({ ...game, phase: "awaitingAuction", auction: { ...auction, order: [0, 0] } }),
		).toBe(false);
		expect(
			isGameState({ ...game, phase: "awaitingAuction", auction: { ...auction, cursor: 5 } }),
		).toBe(false);
		expect(
			isGameState({ ...game, phase: "awaitingAuction", auction: { ...auction, currentBid: -1 } }),
		).toBe(false);
		expect(
			isGameState({ ...game, phase: "awaitingAuction", auction: { ...auction, tile: 99 } }),
		).toBe(false);
		expect(
			isGameState({ ...game, phase: "awaitingAuction", auction: { ...auction, highBidderId: 7 } }),
		).toBe(false);
	});

	it("discards corrupt, partial, or foreign payloads", () => {
		expect(decodeSave(null)).toBeNull();
		expect(decodeSave("")).toBeNull();
		expect(decodeSave("{not json")).toBeNull();
		expect(decodeSave(JSON.stringify({ v: SAVE_VERSION + 1, game: createGame(2) }))).toBeNull();
		expect(decodeSave(JSON.stringify({ v: SAVE_VERSION, game: { players: [] } }))).toBeNull();
		// v2 with a poisoned deck id must not boot.
		const poisoned = createGame(2);
		expect(
			decodeSave(
				JSON.stringify({
					v: SAVE_VERSION,
					game: {
						...poisoned,
						decks: { ...poisoned.decks, anomaly: { draw: ["evil"], discard: [] } },
					},
				}),
			),
		).toBeNull();
	});

	it("rejects ownership referencing seats outside the loaded roster (M8 hardening)", () => {
		const game = createGame(2);
		const forged = (ownerId: number) => ({
			...game,
			ownership: { 2: { ownerId, outposts: 0, starbase: false, mortgaged: false } },
		});
		// A holding for a seat that does not exist in the 2-player roster.
		expect(isGameState(forged(5))).toBe(false);
		expect(decodeSave(JSON.stringify({ v: SAVE_VERSION, game: forged(5) }))).toBeNull();
		// The same payload with a real seat boots — the guard is the range, not the shape.
		expect(isGameState(forged(1))).toBe(true);
		// Legacy envelopes run the same core guard: a forged v1 never half-migrates.
		const forgedV1 = JSON.parse(v1Envelope()) as { v: number; game: Record<string, unknown> };
		forgedV1.game.ownership = { 2: { ownerId: 9, outposts: 1, starbase: false, mortgaged: false } };
		expect(decodeSave(JSON.stringify(forgedV1))).toBeNull();
	});

	it("migrates a hand-written v1 envelope with fresh decks and modifiers off", () => {
		const migrated = decodeSave(v1Envelope());
		expect(migrated).not.toBeNull();
		expect(migrated?.round).toBe(3);
		expect(migrated?.players[0]?.escapeThrusters).toBe(0);
		// M6: legacy seats default to Human commanders with no profile.
		expect(migrated?.players.every((p) => p.controller === "human")).toBe(true);
		expect(migrated?.players.every((p) => p.aiProfile === null)).toBe(true);
		// Lossless: progress fields survive the v1 → v2 → v3 → v4 chain.
		expect(migrated?.players[1]?.pos).toBe(4);
		expect(migrated?.players[1]?.credits).toBe(1440);
		expect(migrated?.ownership[2]?.outposts).toBe(1);
		expect(migrated?.log).toEqual(["Mission start — 2 commanders docked."]);
		expect(migrated?.modifiers).toEqual({
			quickStart: false,
			turnLimit: false,
			hostileTakeover: false,
		});
		expect(migrated?.pendingCard).toBeNull();
		expect(migrated?.victoryReason).toBeNull();
		expect(migrated?.decks.anomaly.draw.slice().sort()).toEqual([...DECK_IDS.anomaly].sort());
		expect(migrated?.decks.anomaly.discard).toEqual([]);
		expect(migrated?.ownership[2]?.outposts).toBe(1);
	});

	it("migrates a v1 gameOver save with the lastStanding reason", () => {
		const over = JSON.parse(v1Envelope()) as { v: number; game: Record<string, unknown> };
		over.game.phase = "gameOver";
		over.game.winnerId = 0;
		const migrated = decodeSave(JSON.stringify(over));
		expect(migrated?.victoryReason).toBe("lastStanding");
	});

	it("rejects corrupt v1 payloads instead of half-migrating them", () => {
		const broken = JSON.parse(v1Envelope()) as { v: number; game: Record<string, unknown> };
		broken.game.players = [];
		expect(decodeSave(JSON.stringify(broken))).toBeNull();
	});

	it("migrates a concrete legacy v2 envelope losslessly to v4", () => {
		const migrated = decodeSave(v2Envelope());
		expect(migrated).not.toBeNull();
		expect(migrated?.players.every((p) => p.controller === "human")).toBe(true);
		expect(migrated?.players.every((p) => p.aiProfile === null)).toBe(true);
		// Everything v2 carried survives: credits, decks, modifiers, log.
		const source = createGame(2);
		expect(migrated?.players[0]?.credits).toBe(source.players[0]?.credits);
		expect(migrated?.modifiers).toEqual(source.modifiers);
		expect(migrated?.decks.anomaly.draw.slice().sort()).toEqual(
			[...source.decks.anomaly.draw].sort(),
		);
	});

	it("rejects a corrupt v2 envelope instead of half-migrating it", () => {
		const broken = JSON.parse(v2Envelope()) as { v: number; game: Record<string, unknown> };
		broken.game.players = [];
		expect(decodeSave(JSON.stringify(broken))).toBeNull();
	});

	it("migrates a concrete legacy v3 envelope losslessly to v4", () => {
		const migrated = decodeSave(v3Envelope());
		expect(migrated).not.toBeNull();
		// M7 default: pre-auction saves restore with no open auction.
		expect(migrated?.auction).toBeNull();
		// Everything v3 carried survives: seats, credits, decks, log.
		const source = createGame(2);
		expect(migrated?.players[0]?.credits).toBe(source.players[0]?.credits);
		expect(migrated?.players.every((p) => p.controller === "human")).toBe(true);
		expect(migrated?.decks.anomaly.draw.slice().sort()).toEqual(
			[...source.decks.anomaly.draw].sort(),
		);
		expect(migrated?.log).toEqual(source.log);
	});

	it("rejects a corrupt v3 envelope instead of half-migrating it", () => {
		const broken = JSON.parse(v3Envelope()) as { v: number; game: Record<string, unknown> };
		broken.game.players = [];
		expect(decodeSave(JSON.stringify(broken))).toBeNull();
	});

	it("rejects forged seat-control values and cross-field violations", () => {
		const game = createGame(2);
		const withSeat = (patch: Record<string, unknown>) => ({
			...game,
			players: [{ ...game.players[0], ...patch }, game.players[1]],
		});
		expect(isGameState(withSeat({ controller: "robot" }))).toBe(false);
		expect(isGameState(withSeat({ aiProfile: "yolo" }))).toBe(false);
		// Human seat carrying a profile, and AI seat without one: both illegal.
		expect(isGameState(withSeat({ aiProfile: "conservative" }))).toBe(false);
		expect(isGameState(withSeat({ controller: "ai" }))).toBe(false);
		// The legal AI seat passes.
		expect(isGameState(withSeat({ controller: "ai", aiProfile: "aggressive" }))).toBe(true);
	});

	it("keeps economy fields optional-safe", () => {
		const game = createGame(2);
		const decoded = decodeSave(
			encodeSave({ ...game, ownership: {}, debt: null, creditorId: null, winnerId: null }),
		);
		expect(decoded?.ownership).toEqual({});
		expect(decoded?.winnerId).toBeNull();
	});
});

/**
 * M4–M6: the view preferences and save lifecycle run against an in-memory
 * Storage shim (the Vitest environment is node — no localStorage).
 */
describe("view preferences & save lifecycle (M4–M6)", () => {
	function installMemoryStorage(): Map<string, string> {
		const backing = new Map<string, string>();
		const shim: Storage = {
			get length() {
				return backing.size;
			},
			clear() {
				backing.clear();
			},
			getItem(key: string) {
				return backing.get(key) ?? null;
			},
			key(index: number) {
				return [...backing.keys()][index] ?? null;
			},
			removeItem(key: string) {
				backing.delete(key);
			},
			setItem(key: string, value: string) {
				backing.set(key, value);
			},
		};
		Object.defineProperty(globalThis, "localStorage", {
			value: shim,
			configurable: true,
			writable: true,
		});
		return backing;
	}

	it("defaults to unmuted and round-trips the preference under MUTE_KEY", () => {
		const backing = installMemoryStorage();
		expect(loadMutePref()).toBe(false);

		storeMutePref(true);
		expect(loadMutePref()).toBe(true);
		expect(backing.get(MUTE_KEY)).toBe("1");

		storeMutePref(false);
		expect(loadMutePref()).toBe(false);
		expect(backing.get(MUTE_KEY)).toBe("0");
	});

	it("keeps the mute preference independent of save clears", () => {
		installMemoryStorage();
		saveGame(createGame(2));
		storeMutePref(true);

		clearSave();
		expect(loadGame()).toBeNull();
		expect(loadMutePref()).toBe(true);
	});

	it("defaults the graphics preference to null and round-trips under GRAPHICS_KEY", () => {
		const backing = installMemoryStorage();
		expect(loadGraphicsPref()).toBeNull();

		storeGraphicsPref("enhanced");
		expect(loadGraphicsPref()).toBe("enhanced");
		expect(backing.get(GRAPHICS_KEY)).toBe("enhanced");

		storeGraphicsPref("classic");
		expect(loadGraphicsPref()).toBe("classic");
	});

	it("treats corrupt or foreign graphics values as absent", () => {
		const backing = installMemoryStorage();
		backing.set(GRAPHICS_KEY, "ultra-hd");
		expect(loadGraphicsPref()).toBeNull();

		backing.set(GRAPHICS_KEY, "");
		expect(loadGraphicsPref()).toBeNull();
	});

	it("keeps the graphics preference independent of save clears", () => {
		installMemoryStorage();
		saveGame(createGame(2));
		storeGraphicsPref("enhanced");

		clearSave();
		expect(loadGame()).toBeNull();
		expect(loadGraphicsPref()).toBe("enhanced");
	});

	it("defaults the AI speed preference to null and round-trips under AI_SPEED_KEY", () => {
		const backing = installMemoryStorage();
		expect(loadAiSpeedPref()).toBeNull();

		storeAiSpeedPref("fast");
		expect(loadAiSpeedPref()).toBe("fast");
		expect(backing.get(AI_SPEED_KEY)).toBe("fast");

		storeAiSpeedPref("normal");
		expect(loadAiSpeedPref()).toBe("normal");
		expect(backing.get(AI_SPEED_KEY)).toBe("normal");
	});

	it("treats corrupt or foreign AI speed values as absent", () => {
		const backing = installMemoryStorage();
		backing.set(AI_SPEED_KEY, "warp-9");
		expect(loadAiSpeedPref()).toBeNull();

		backing.set(AI_SPEED_KEY, "");
		expect(loadAiSpeedPref()).toBeNull();
	});

	it("keeps the AI speed preference independent of save clears", () => {
		installMemoryStorage();
		saveGame(createGame(2));
		storeAiSpeedPref("fast");

		clearSave();
		expect(loadGame()).toBeNull();
		expect(loadAiSpeedPref()).toBe("fast");
	});

	it("round-trips a saved match through loadGame", () => {
		installMemoryStorage();
		const game = createGame(4);
		saveGame(game);
		expect(loadGame()).toEqual(game);
		clearSave();
		expect(loadGame()).toBeNull();
	});

	it("degrades silently when storage throws (quota / private mode)", () => {
		const backing = installMemoryStorage();
		backing.clear();
		// Poison the shim: every access throws.
		Object.defineProperty(globalThis, "localStorage", {
			value: {
				getItem() {
					throw new Error("quota");
				},
				setItem() {
					throw new Error("quota");
				},
				removeItem() {
					throw new Error("quota");
				},
			},
			configurable: true,
			writable: true,
		});
		expect(() => saveGame(createGame(2))).not.toThrow();
		expect(() => storeMutePref(true)).not.toThrow();
		expect(() => storeGraphicsPref("enhanced")).not.toThrow();
		expect(loadMutePref()).toBe(false);
		expect(loadGraphicsPref()).toBeNull();
		expect(loadGame()).toBeNull();
		expect(clearSave).not.toThrow();
	});
});
