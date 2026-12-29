import { describe, expect, it } from "vitest";
import { resolveCard } from "$lib/engine/card-actions";
import {
	acceptTrade,
	bidAuction,
	createGame,
	passPurchase,
	proposeTrade,
	rollDiceAndMove,
} from "$lib/engine/game";
import {
	clearGame,
	invalidateGame,
	loadGame,
	loadSettings,
	SAVE_INVALID_KEY,
	SAVE_KEY,
	SETTINGS_KEY,
	type StorageLike,
	saveGame,
	saveSettings,
} from "./persistence";
import { SAVE_BACKUP_KEY } from "./save-backup";
import { createScenario } from "./scenarios";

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

describe("versioned game persistence", () => {
	it("round-trips state and remaining deterministic session metadata", () => {
		const storage = new MemoryStorage();
		const state = createGame(2, { random: () => 0.25 });
		const session = {
			activity: ["Match started", "Player 1 rolled 2 + 3"],
			dice: {
				queue: [
					[1, 2],
					[3, 4],
				] as const,
				strict: true,
			},
			cards: ["solar-wind", "hull-repair"] as const,
		};
		expect(saveGame(state, session, storage)).toBe(true);
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status !== "ready") return;
		expect(loaded.save.schemaVersion).toBe(3);
		expect(loaded.save.state).toEqual(state);
		expect(loaded.save.session).toEqual(session);
	});

	it("round-trips an active auction with its bidder and highest bid", () => {
		const storage = new MemoryStorage();
		let state = passPurchase(rollDiceAndMove(createGame(3), [1, 1], () => 0));
		expect(state.phase.status).toBe("auction");
		state = bidAuction(state, 10);
		expect(state.phase.status).toBe("auction");
		if (state.phase.status !== "auction") return;
		expect(state.phase.bidderId).toBe(1);
		expect(state.phase.highestBid).toBe(10);
		const session = {
			activity: ["auction"],
			dice: { queue: [], strict: false },
			cards: [],
		} as const;
		expect(saveGame(state, session, storage)).toBe(true);
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status !== "ready") return;
		expect(loaded.save.state).toEqual(state);
		expect(loaded.save.session).toEqual(session);
	});

	it("round-trips a pending direct trade atomically", () => {
		const storage = new MemoryStorage();
		const state = proposeTrade(createGame(2), {
			proposerId: 0,
			recipientId: 1,
			proposerSide: { credits: 100, spaceIndexes: [], escapeThrusters: 0 },
			recipientSide: { credits: 0, spaceIndexes: [], escapeThrusters: 0 },
		});
		expect(state.phase.status).toBe("trade");
		const session = { activity: ["trade"], dice: { queue: [], strict: false }, cards: [] } as const;
		expect(saveGame(state, session, storage)).toBe(true);
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status !== "ready") return;
		expect(loaded.save.state).toEqual(state);
		expect(loaded.save.session).toEqual(session);
	});

	it("round-trips a pending asset and Escape Thruster trade", () => {
		const storage = new MemoryStorage();
		let state = createGame(2);
		const deck = state.decks["subspace-transmission"];
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0
					? { ...player, heldCards: [...player.heldCards, "escape-thrusters"] }
					: player,
			),
			assets: state.assets.map((asset) =>
				asset.spaceIndex === 1 ? { ...asset, ownerId: 0, tier: 0, mortgaged: false } : asset,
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
		const pending = proposeTrade(state, {
			proposerId: 0,
			recipientId: 1,
			proposerSide: { credits: 25, spaceIndexes: [1], escapeThrusters: 1 },
			recipientSide: { credits: 50, spaceIndexes: [], escapeThrusters: 0 },
		});
		expect(saveGame(pending, { activity: ["asset trade"] }, storage)).toBe(true);
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status !== "ready") return;
		expect(loaded.save.state).toEqual(pending);
		const accepted = acceptTrade(loaded.save.state);
		expect(accepted.assets.find((asset) => asset.spaceIndex === 1)?.ownerId).toBe(1);
		expect(accepted.players[0].heldCards).not.toContain("escape-thrusters");
		expect(accepted.players[1].heldCards).toContain("escape-thrusters");
		expect(accepted.players.map((player) => player.credits)).toEqual([1525, 1475]);
	});

	it("round-trips card debt provenance and its session queues", () => {
		const storage = new MemoryStorage();
		let state = createGame(2);
		state = {
			...state,
			players: state.players.map((player) =>
				player.id === 0 ? { ...player, position: 2, credits: 0 } : player,
			),
			assets: state.assets.map((asset) =>
				asset.spaceIndex === 1 ? { ...asset, ownerId: 0, tier: 1 } : asset,
			),
		};
		state = resolveCard(rollDiceAndMove(state, [1, 1], () => 0, "solar-flare"));
		expect(state.phase.status).toBe("liquidation");
		const session = { activity: [], dice: { queue: [], strict: false }, cards: [] } as const;
		expect(saveGame(state, session, storage)).toBe(true);
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status !== "ready") return;
		expect(loaded.save.state).toEqual(state);
		expect(loaded.save.session).toEqual(session);
	});

	it("rejects card queues that cannot be drawn from the saved decks", () => {
		const storage = new MemoryStorage();
		const state = createGame(2);
		const cosmic = state.decks["cosmic-anomaly"];
		const invalidState = {
			...state,
			decks: {
				...state.decks,
				"cosmic-anomaly": {
					...cosmic,
					draw: cosmic.draw.filter((card) => card !== "solar-flare"),
					discard: [...cosmic.discard, "solar-flare"],
				},
			},
		};
		storage.setItem(
			SAVE_KEY,
			JSON.stringify({
				schemaVersion: 1,
				state: invalidState,
				session: { activity: [], cards: ["solar-flare"] },
			}),
		);
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBeNull();

		const reshuffledState = {
			...state,
			decks: {
				...state.decks,
				"cosmic-anomaly": {
					...cosmic,
					draw: [],
					discard: [...cosmic.draw, ...cosmic.discard],
				},
			},
		};
		expect(saveGame(reshuffledState, { activity: [], cards: ["solar-flare"] }, storage)).toBe(true);
		expect(loadGame(storage).status).toBe("ready");
	});

	it("rejects a card preference for the wrong next deterministic draw deck", () => {
		const storage = new MemoryStorage();
		const state = createScenario("repeat-card", 2);
		const envelope = {
			schemaVersion: 1,
			state,
			session: {
				activity: [],
				dice: { queue: [[1, 1]], strict: true },
				cards: ["hull-repair"],
			},
		};
		storage.setItem(SAVE_KEY, JSON.stringify(envelope));
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBeNull();

		storage.setItem(
			SAVE_KEY,
			JSON.stringify({
				...envelope,
				session: { ...envelope.session, cards: ["solar-wind"] },
			}),
		);
		expect(loadGame(storage).status).toBe("ready");
	});

	it("preserves the previous save and queued inputs when writes fail", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		const previousSession = {
			activity: ["before"],
			dice: { queue: [[1, 1]], strict: true },
			cards: ["hull-repair"],
		} as const;
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const before = storage.getItem(SAVE_KEY);
		const setItem = storage.setItem.bind(storage);
		const removeItem = storage.removeItem.bind(storage);
		const next = rollDiceAndMove(previous, [2, 2]);
		storage.setItem = (key, value) => {
			if (key === SAVE_KEY) throw new Error("write blocked");
			MemoryStorage.prototype.setItem.call(storage, key, value);
		};
		storage.removeItem = (key) => {
			if (key === SAVE_KEY) throw new Error("cleanup blocked");
			MemoryStorage.prototype.removeItem.call(storage, key);
		};
		expect(
			saveGame(
				next,
				{ activity: ["after"], dice: { queue: [[3, 3]], strict: true }, cards: [] },
				storage,
			),
		).toBe(false);
		expect(storage.getItem(SAVE_KEY)).toBe(before);
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		storage.setItem = setItem;
		storage.removeItem = removeItem;
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status === "ready") {
			expect(loaded.save.state).toEqual(previous);
			expect(loaded.save.session).toEqual(previousSession);
		}
	});

	it("rolls back a write that throws after changing storage", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		const previousSession = {
			activity: ["before"],
			dice: { queue: [[1, 1]], strict: true },
			cards: [],
		} as const;
		expect(saveGame(previous, previousSession, storage)).toBe(true);
		const before = storage.getItem(SAVE_KEY);
		const setItem = storage.setItem.bind(storage);
		let failNextWrite = true;
		storage.setItem = (key, value) => {
			setItem(key, value);
			if (key === SAVE_KEY && failNextWrite) {
				failNextWrite = false;
				throw new Error("write failed after mutation");
			}
		};
		const next = rollDiceAndMove(previous, [2, 2]);
		expect(
			saveGame(
				next,
				{ activity: ["after"], dice: { queue: [], strict: false }, cards: [] },
				storage,
			),
		).toBe(false);
		expect(storage.getItem(SAVE_KEY)).toBe(before);
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status === "ready") expect(loaded.save.session).toEqual(previousSession);
	});

	it("restores the previous raw envelope when invalid-marker cleanup fails", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, undefined, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY);
		storage.setItem(SAVE_BACKUP_KEY, previousRaw as string);
		storage.setItem(SAVE_INVALID_KEY, "1");
		const setItem = storage.setItem.bind(storage);
		storage.setItem = (key, value) => setItem(key, value);
		storage.removeItem = (key) => {
			if (key === SAVE_INVALID_KEY) throw new Error("marker cleanup blocked");
			MemoryStorage.prototype.removeItem.call(storage, key);
		};
		const next = rollDiceAndMove(previous, [1, 1]);
		expect(
			saveGame(next, { activity: [], dice: { queue: [], strict: false }, cards: [] }, storage),
		).toBe(false);
		expect(storage.getItem(SAVE_KEY)).toBe(previousRaw);
		expect(storage.getItem(SAVE_INVALID_KEY)).toBe("0");
		storage.removeItem = (key) => MemoryStorage.prototype.removeItem.call(storage, key);
		const loaded = loadGame(storage);
		expect(loaded.status).toBe("ready");
		if (loaded.status === "ready") {
			expect(loaded.save.state).toEqual(previous);
			expect(loaded.save.session).toBeUndefined();
		}
		expect(storage.getItem(SAVE_KEY)).toBe(previousRaw);
		expect(storage.getItem(SAVE_INVALID_KEY)).toBeNull();
	});

	it("recovers the raw backup when marker cleanup and rewrite both fail", () => {
		const storage = new MemoryStorage();
		const previous = createGame(2);
		expect(saveGame(previous, undefined, storage)).toBe(true);
		const previousRaw = storage.getItem(SAVE_KEY);
		const setItem = storage.setItem.bind(storage);
		const removeItem = storage.removeItem.bind(storage);
		setItem(SAVE_BACKUP_KEY, previousRaw as string);
		setItem(SAVE_INVALID_KEY, "1");
		storage.setItem = (key, value) => {
			if (key === SAVE_INVALID_KEY) throw new Error("marker write blocked");
			setItem(key, value);
		};
		storage.removeItem = (key) => {
			if (key === SAVE_INVALID_KEY) throw new Error("marker cleanup blocked");
			removeItem(key);
		};
		const next = rollDiceAndMove(previous, [1, 1]);
		expect(saveGame(next, undefined, storage)).toBe(false);
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBe(previousRaw);
		storage.setItem = setItem;
		storage.removeItem = removeItem;
		expect(loadGame(storage).status).toBe("ready");
	});

	it("removes corrupt and incompatible saves without throwing", () => {
		const storage = new MemoryStorage();
		storage.setItem(SAVE_KEY, "not json");
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		storage.setItem(SAVE_KEY, JSON.stringify({ schemaVersion: 99, state: {} }));
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "incompatible" });
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		storage.setItem(SAVE_KEY, JSON.stringify({ schemaVersion: 1, state: { players: null } }));
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("clears only the game save and tolerates storage failures", () => {
		const storage = new MemoryStorage();
		const state = createGame(2);
		saveGame(state, undefined, storage);
		saveSettings({ schemaVersion: 1, muted: true }, storage);
		clearGame(storage);
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		expect(loadSettings(storage).muted).toBe(true);
		const failing: StorageLike = {
			getItem: () => {
				throw new Error("blocked");
			},
			setItem: () => {
				throw new Error("blocked");
			},
			removeItem: () => {
				throw new Error("blocked");
			},
		};
		expect(loadGame(failing)).toEqual({ status: "empty" });
		expect(saveGame(state, undefined, failing)).toBe(false);
		expect(() => clearGame(failing)).not.toThrow();
	});

	it("invalidates explicitly when both writing and cleanup fail", () => {
		const storage = new MemoryStorage();
		const state = createGame(2);
		expect(saveGame(state, undefined, storage)).toBe(true);
		const setItem = storage.setItem.bind(storage);
		const removeItem = storage.removeItem.bind(storage);
		storage.setItem = (key, value) => {
			if (key === SAVE_KEY) throw new Error("write blocked");
			setItem(key, value);
		};
		storage.removeItem = (key) => {
			if (key === SAVE_KEY) throw new Error("cleanup blocked");
			removeItem(key);
		};
		expect(invalidateGame(storage)).toBe(true);
		expect(storage.getItem(SAVE_INVALID_KEY)).toBe("1");
		expect(loadGame(storage)).toEqual({ status: "invalid", reason: "corrupt" });
	});

	it("keeps mute settings separate and versioned", () => {
		const storage = new MemoryStorage();
		expect(loadSettings(storage).muted).toBe(false);
		expect(saveSettings({ schemaVersion: 1, muted: true }, storage)).toBe(true);
		expect(loadSettings(storage)).toEqual({ schemaVersion: 1, muted: true, aiSpeed: "normal" });
		storage.setItem(SETTINGS_KEY, JSON.stringify({ schemaVersion: 1, muted: "yes" }));
		expect(loadSettings(storage).muted).toBe(false);
	});
});
