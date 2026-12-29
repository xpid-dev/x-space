import { describe, expect, it } from "vitest";
import {
	bidAuction,
	createGame,
	passPurchase,
	proposeTrade,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import { loadGame, parseSave, SAVE_KEY, type StorageLike } from "./persistence";
import { SAVE_BACKUP_KEY } from "./save-backup";

class MemoryStorage implements StorageLike {
	readonly values = new Map<string, string>();
	getItem(key: string): string | null {
		return this.values.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.values.set(key, value);
	}
	removeItem(key: string): void {
		this.values.delete(key);
	}
}

function legacyEnvelope(state: GameState, schemaVersion: 1 | 2): string {
	return JSON.stringify({
		schemaVersion,
		state: {
			...state,
			players: state.players.map((player) => ({
				id: player.id,
				name: player.name,
				color: player.color,
				icon: player.icon,
				credits: player.credits,
				position: player.position,
				inBlackHole: player.inBlackHole,
				blackHoleTurns: player.blackHoleTurns,
				bankrupt: player.bankrupt,
				heldCards: player.heldCards,
			})),
		},
		session: { activity: ["legacy"], dice: { queue: [], strict: false } },
	});
}

describe("schema-specific pending interactions", () => {
	it("rejects v3 auction and trade phases in legacy envelopes", () => {
		const auction = passPurchase(rollDiceAndMove(createGame(2), [1, 1]));
		const trade = proposeTrade(createGame(2), {
			proposerId: 0,
			recipientId: 1,
			proposerSide: { credits: 100, spaceIndexes: [], escapeThrusters: 0 },
			recipientSide: { credits: 0, spaceIndexes: [], escapeThrusters: 0 },
		});
		for (const schemaVersion of [1, 2] as const) {
			expect(() => parseSave({ schemaVersion, state: auction })).toThrow(/schema v3/);
			expect(() => parseSave({ schemaVersion, state: trade })).toThrow(/schema v3/);
			const storage = new MemoryStorage();
			storage.setItem(SAVE_KEY, JSON.stringify({ schemaVersion, state: auction }));
			expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
			expect(storage.getItem(SAVE_KEY)).toBeNull();
		}
	});

	it("rejects a highest bidder outside the auction participants", () => {
		const passed = passPurchase(rollDiceAndMove(createGame(2), [1, 1]));
		if (passed.phase.status !== "auction") throw new Error("Expected an auction");
		const tampered: GameState = {
			...passed,
			phase: { ...passed.phase, bidderId: 0, highestBid: 10 },
		};
		expect(() => parseSave({ schemaVersion: 3, state: tampered })).toThrow(/highest bidder/);
	});
	it("rejects malformed auction rings and opening actors", () => {
		const passed = passPurchase(rollDiceAndMove(createGame(3), [1, 1]));
		if (passed.phase.status !== "auction") throw new Error("Expected an auction");
		const incomplete: GameState = {
			...passed,
			phase: { ...passed.phase, bidders: [1], actorId: 1 },
		};
		const outOfTurn: GameState = {
			...passed,
			phase: { ...passed.phase, actorId: 2 },
		};
		expect(() => parseSave({ schemaVersion: 3, state: incomplete })).toThrow(/bidder ring/);
		expect(() => parseSave({ schemaVersion: 3, state: outOfTurn })).toThrow(/opening bidder/);
	});

	it("rejects non-canonical auction continuation and injected opening drops", () => {
		let continued = passPurchase(rollDiceAndMove(createGame(4), [1, 1]));
		continued = bidAuction(continued, 10);
		if (continued.phase.status !== "auction") throw new Error("Expected an active auction");
		const outOfTurn: GameState = {
			...continued,
			phase: { ...continued.phase, actorId: 3 },
		};
		expect(() => parseSave({ schemaVersion: 3, state: outOfTurn })).toThrow(/actor/);

		const opened = passPurchase(rollDiceAndMove(createGame(3), [1, 1]));
		if (opened.phase.status !== "auction") throw new Error("Expected an opening auction");
		const injectedDrop: GameState = {
			...opened,
			phase: { ...opened.phase, dropped: [2] },
		};
		expect(() => parseSave({ schemaVersion: 3, state: injectedDrop })).toThrow(/opening bidder/);
	});
});

describe("lossless seat metadata migration", () => {
	for (const schemaVersion of [1, 2] as const) {
		it(`migrates schema ${schemaVersion} seats to Human and writes v3`, () => {
			const storage = new MemoryStorage();
			const raw = legacyEnvelope(createGame(2), schemaVersion);
			storage.setItem(SAVE_KEY, raw);
			const loaded = loadGame(storage);
			expect(loaded.status).toBe("ready");
			if (loaded.status !== "ready") return;
			expect(loaded.save.schemaVersion).toBe(3);
			expect(loaded.save.state.players.every((player) => player.controller === "human")).toBe(true);
			expect(loaded.save.session?.activity).toEqual(["legacy"]);
			expect(JSON.parse(storage.getItem(SAVE_KEY) ?? "{}").schemaVersion).toBe(3);
		});
	}

	it("preserves v2 AI seat metadata while writing schema v3", () => {
		const storage = new MemoryStorage();
		const envelope = JSON.parse(legacyEnvelope(createGame(2), 2));
		envelope.state.players[0].controller = "ai";
		envelope.state.players[0].aiProfile = "aggressive";
		envelope.state.players[1].controller = "human";
		storage.setItem(SAVE_KEY, JSON.stringify(envelope));
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status !== "ready") return;
		expect(loaded.save.schemaVersion).toBe(3);
		expect(loaded.save.state.players[0]).toMatchObject({
			controller: "ai",
			aiProfile: "aggressive",
		});
		expect(loaded.save.state.players[1]).toMatchObject({ controller: "human" });
		expect(JSON.parse(storage.getItem(SAVE_KEY) ?? "{}").schemaVersion).toBe(3);
	});

	it("rejects current-schema seats without metadata instead of rewriting them as Human", () => {
		const envelope = JSON.parse(JSON.stringify({ schemaVersion: 3, state: createGame(2) }));
		for (const player of envelope.state.players) {
			delete player.controller;
			delete player.aiProfile;
		}
		expect(() => parseSave(envelope)).toThrow(/seat metadata/);
		const storage = new MemoryStorage();
		storage.setItem(SAVE_KEY, JSON.stringify(envelope));
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("preserves raw v1 and rejects a failed atomic v3 write-back", () => {
		const storage = new MemoryStorage();
		const raw = legacyEnvelope(createGame(2), 1);
		storage.setItem(SAVE_KEY, raw);
		storage.setItem = (key, value) => {
			if (key === SAVE_KEY) throw new Error("v3 write blocked");
			MemoryStorage.prototype.setItem.call(storage, key, value);
		};
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBe(raw);
		expect(storage.getItem(SAVE_BACKUP_KEY)).not.toBeNull();
	});
});
