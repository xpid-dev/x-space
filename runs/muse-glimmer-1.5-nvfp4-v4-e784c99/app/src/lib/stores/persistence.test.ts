import { describe, expect, it } from "vitest";
import { seededRng } from "$lib/engine/cards";
import { createGame, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, Player } from "$lib/engine/types";
import {
	AI_SPEED_KEY,
	clearSave,
	GRAPHICS_KEY,
	loadAiSpeed,
	loadGame,
	loadGraphics,
	loadMuted,
	MUTE_KEY,
	migrateV1State,
	SAVE_KEY,
	SAVE_VERSION,
	saveAiSpeed,
	saveGame,
	saveGraphics,
	saveMuted,
} from "./persistence";

class MemoryStorage {
	private map = new Map<string, string>();
	getItem(key: string): string | null {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.map.set(key, value);
	}
	removeItem(key: string): void {
		this.map.delete(key);
	}
}

function freshGame(): GameState {
	return createGame(2, { rng: seededRng(42) });
}

describe("persistence round-trip", () => {
	it("saves and loads a fresh game identically", () => {
		const storage = new MemoryStorage();
		const game = freshGame();
		saveGame(game, storage);
		expect(loadGame(storage)).toEqual(game);
	});

	it("round-trips a mid-game state with decks, ownership and thrusters", () => {
		const storage = new MemoryStorage();
		let game = freshGame();
		game = rollDiceAndMove(game, [3, 2], undefined, seededRng(7));
		// Simulate a held thruster + drawn cards by round-tripping anyway.
		const withThruster: GameState = {
			...game,
			players: game.players.map((p, i) => (i === 0 ? { ...p, hasEscapeThrusters: true } : p)),
		};
		// A held thruster means it is out of the subspace cycle.
		const subspace = { ...withThruster.decks.subspace };
		subspace.discardPile = subspace.discardPile.filter((id) => id !== "escape-thrusters");
		subspace.drawPile = subspace.drawPile.filter((id) => id !== "escape-thrusters");
		const state = { ...withThruster, decks: { ...withThruster.decks, subspace } };
		saveGame(state, storage);
		expect(loadGame(storage)).toEqual(state);
	});

	it("clearSave removes the save", () => {
		const storage = new MemoryStorage();
		saveGame(freshGame(), storage);
		clearSave(storage);
		expect(loadGame(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("loadGame with no save returns null", () => {
		expect(loadGame(new MemoryStorage())).toBeNull();
	});
});

describe("v1 -> v2 migration", () => {
	function stripControllers(state: GameState): GameState {
		return {
			...state,
			players: state.players.map((p) => {
				const copy = { ...p } as Record<string, unknown>;
				delete copy.controller;
				delete copy.aiProfile;
				return copy as unknown as Player;
			}),
		};
	}

	/** A concrete legacy v1 envelope: a mid-game state with no controller fields. */
	function legacyV1Fixture(): string {
		let game = freshGame();
		game = rollDiceAndMove(game, [3, 2], undefined, seededRng(7));
		return JSON.stringify({ version: 1, state: stripControllers(game) });
	}

	it("migrates losslessly, defaulting every seat to Human", () => {
		const storage = new MemoryStorage();
		storage.setItem(SAVE_KEY, legacyV1Fixture());
		const loaded = loadGame(storage);
		expect(loaded).not.toBeNull();
		// Progress is untouched except for the new seat fields.
		const original = JSON.parse(legacyV1Fixture()) as { version: number; state: GameState };
		expect(stripControllers(loaded as GameState)).toEqual(original.state);
		expect(loaded?.players.every((p) => p.controller === "human" && p.aiProfile === null)).toBe(
			true,
		);
		// The next write is v2.
		saveGame(loaded as GameState, storage);
		const written = JSON.parse(storage.getItem(SAVE_KEY) ?? "null") as { version: number };
		expect(written.version).toBe(3);
	});

	it("migrateV1State is pure and preserves everything else", () => {
		const game = freshGame();
		const migrated = migrateV1State(game);
		expect(migrated).not.toBe(game);
		expect(migrated.players).toEqual(
			game.players.map((p) => ({ ...p, controller: "human", aiProfile: null })),
		);
		expect(migrated.round).toBe(game.round);
		expect(migrated.decks).toEqual(game.decks);
		expect(migrated.pendingTrade).toBeNull();
	});

	it("migrates a concrete v2 save losslessly to v3 (only pendingTrade is added)", () => {
		const storage = new MemoryStorage();
		let game = freshGame();
		game = rollDiceAndMove(game, [3, 2], undefined, seededRng(7));
		const v2Shape = { ...(game as unknown as Record<string, unknown>) };
		delete v2Shape.pendingTrade;
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 2, state: v2Shape }));
		const loaded = loadGame(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.pendingTrade).toBeNull();
		const rest = { ...(loaded as unknown as Record<string, unknown>) };
		delete rest.pendingTrade;
		expect(rest).toEqual(v2Shape);
		saveGame(loaded as GameState, storage);
		const written = JSON.parse(storage.getItem(SAVE_KEY) ?? "null") as { version: number };
		expect(written.version).toBe(3);
	});

	it("rejects v2 seats with inconsistent controller/profile", () => {
		const storage = new MemoryStorage();
		const game = freshGame();
		const badHuman: GameState = {
			...game,
			players: game.players.map((p, i) =>
				i === 0 ? { ...p, controller: "human" as const, aiProfile: "aggressive" as const } : p,
			),
		};
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 3, state: badHuman }));
		expect(loadGame(storage)).toBeNull();
		const badAi: GameState = {
			...game,
			players: game.players.map((p, i) =>
				i === 0 ? { ...p, controller: "ai" as const, aiProfile: null } : p,
			),
		};
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 3, state: badAi }));
		expect(loadGame(storage)).toBeNull();
	});

	it("accepts v2 AI seats", () => {
		const storage = new MemoryStorage();
		const game = freshGame();
		const withAi: GameState = {
			...game,
			players: game.players.map((p, i) =>
				i === 1 ? { ...p, controller: "ai" as const, aiProfile: "aggressive" as const } : p,
			),
		};
		saveGame(withAi, storage);
		expect(loadGame(storage)).toEqual(withAi);
		expect(SAVE_VERSION).toBe(3);
	});
});

describe("v3 auction / trade pending state", () => {
	it("round-trips a mid-auction state", () => {
		const storage = new MemoryStorage();
		const auction: GameState = {
			...freshGame(),
			phase: "awaitingAuction",
			pendingAction: {
				kind: "auction",
				spaceIndex: 2,
				currentBid: 10,
				highBidderId: "p1",
				currentBidderId: "p0",
				participants: ["p1", "p0"],
			},
		};
		saveGame(auction, storage);
		expect(loadGame(storage)).toEqual(auction);
	});

	it("round-trips a mid-trade state", () => {
		const storage = new MemoryStorage();
		const trading: GameState = {
			...freshGame(),
			ownership: { 2: { ownerId: "p0", upgradeLevel: 0, mortgaged: false } },
			pendingTrade: {
				proposerId: "p0",
				recipientId: "p1",
				creditsFromProposer: 0,
				creditsFromRecipient: 0,
				spacesFromProposer: [2],
				spacesFromRecipient: [],
				thrustersFromProposer: false,
				thrustersFromRecipient: false,
			},
		};
		saveGame(trading, storage);
		expect(loadGame(storage)).toEqual(trading);
	});

	it("rejects (never throws on) out-of-range pendingTrade space indices", () => {
		// spaceAt throws RangeError off-board; validation must range-check
		// first so a corrupt v3 save is rejected and cleared, not a crash.
		const base: GameState = {
			...freshGame(),
			pendingTrade: {
				proposerId: "p0",
				recipientId: "p1",
				creditsFromProposer: 0,
				creditsFromRecipient: 0,
				spacesFromProposer: [],
				spacesFromRecipient: [],
				thrustersFromProposer: false,
				thrustersFromRecipient: false,
			},
		};
		for (const bad of [
			{ ...base.pendingTrade, spacesFromProposer: [999] },
			{ ...base.pendingTrade, spacesFromProposer: [-1] },
			{ ...base.pendingTrade, spacesFromRecipient: [999] },
			{ ...base.pendingTrade, spacesFromRecipient: [-1] },
			{ ...base.pendingTrade, spacesFromProposer: [0] }, // in-range, non-purchasable
		]) {
			const storage = new MemoryStorage();
			storage.setItem(
				SAVE_KEY,
				JSON.stringify({ version: 3, state: { ...base, pendingTrade: bad } }),
			);
			let loaded: GameState | null = null;
			expect(() => {
				loaded = loadGame(storage);
			}).not.toThrow();
			expect(loaded).toBeNull();
			expect(storage.getItem(SAVE_KEY)).toBeNull();
		}
	});

	it("rejects phase/pending mismatches and trades for spaces the giver does not own", () => {
		const storage = new MemoryStorage();
		const mismatch: GameState = {
			...freshGame(),
			phase: "awaitingAuction",
			pendingAction: { kind: "buy", spaceIndex: 2 },
		};
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 3, state: mismatch }));
		expect(loadGame(storage)).toBeNull();
		const badTrade: GameState = {
			...freshGame(),
			pendingTrade: {
				proposerId: "p0",
				recipientId: "p1",
				creditsFromProposer: 0,
				creditsFromRecipient: 0,
				spacesFromProposer: [2],
				spacesFromRecipient: [],
				thrustersFromProposer: false,
				thrustersFromRecipient: false,
			},
		};
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 3, state: badTrade }));
		expect(loadGame(storage)).toBeNull();
	});
});

describe("AI speed persistence", () => {
	it("defaults to normal and round-trips fast", () => {
		const storage = new MemoryStorage();
		expect(loadAiSpeed(storage)).toBe("normal");
		saveAiSpeed("fast", storage);
		expect(storage.getItem(AI_SPEED_KEY)).toBe("fast");
		expect(loadAiSpeed(storage)).toBe("fast");
	});
	it("invalid values fall back to normal and are removed", () => {
		const storage = new MemoryStorage();
		storage.setItem(AI_SPEED_KEY, "turbo");
		expect(loadAiSpeed(storage)).toBe("normal");
		expect(storage.getItem(AI_SPEED_KEY)).toBeNull();
	});
});

describe("persistence rejects corrupt saves", () => {
	function expectRejected(raw: string): void {
		const storage = new MemoryStorage();
		storage.setItem(SAVE_KEY, raw);
		expect(loadGame(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	}

	it("rejects invalid JSON", () => expectRejected("{not json"));
	it("rejects a missing version", () => {
		const storage = new MemoryStorage();
		storage.setItem(SAVE_KEY, JSON.stringify({ state: freshGame() }));
		expect(loadGame(storage)).toBeNull();
	});
	it("rejects a future version", () => {
		expectRejected(JSON.stringify({ version: 99, state: freshGame() }));
	});
	it("rejects a wrong-typed player count", () => {
		const game = freshGame();
		expectRejected(
			JSON.stringify({ version: 2, state: { ...game, players: game.players.slice(0, 1) } }),
		);
	});
	it("rejects out-of-range positions", () => {
		const game = freshGame();
		expectRejected(
			JSON.stringify({
				version: 2,
				state: {
					...game,
					players: game.players.map((p, i) => (i === 0 ? { ...p, position: 28 } : p)),
				},
			}),
		);
	});
	it("rejects negative credits", () => {
		const game = freshGame();
		expectRejected(
			JSON.stringify({
				version: 2,
				state: {
					...game,
					players: game.players.map((p, i) => (i === 0 ? { ...p, credits: -5 } : p)),
				},
			}),
		);
	});
	it("rejects ownership of a non-purchasable space", () => {
		const game = freshGame();
		expectRejected(
			JSON.stringify({
				version: 2,
				state: {
					...game,
					ownership: { 0: { ownerId: "p0", upgradeLevel: 0, mortgaged: false } },
				},
			}),
		);
	});
	it("rejects duplicated deck cards", () => {
		const game = freshGame();
		const anomaly = { ...game.decks.anomaly };
		anomaly.discardPile = [anomaly.drawPile[0] as string];
		expectRejected(
			JSON.stringify({
				version: 2,
				state: { ...game, decks: { ...game.decks, anomaly } },
			}),
		);
	});
	it("rejects a missing deck card", () => {
		const game = freshGame();
		const anomaly = { ...game.decks.anomaly };
		anomaly.drawPile = anomaly.drawPile.slice(1);
		expectRejected(
			JSON.stringify({
				version: 2,
				state: { ...game, decks: { ...game.decks, anomaly } },
			}),
		);
	});
	it("rejects unknown phase and unknown winner", () => {
		const game = freshGame();
		expectRejected(JSON.stringify({ version: 2, state: { ...game, phase: "nope" } }));
		expectRejected(JSON.stringify({ version: 2, state: { ...game, winnerId: "p9" } }));
	});
	it("never throws when storage throws", () => {
		const hostile = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("denied");
			},
			removeItem: () => {
				throw new Error("denied");
			},
		};
		expect(() => saveGame(freshGame(), hostile)).not.toThrow();
		expect(loadGame(hostile)).toBeNull();
		expect(() => clearSave(hostile)).not.toThrow();
	});
});

describe("persistence never throws on hostile storage", () => {
	class ThrowingStorage {
		getItem(): string | null {
			throw new Error("denied");
		}
		setItem(): void {
			throw new Error("quota");
		}
		removeItem(): void {
			throw new Error("denied");
		}
	}

	it("loadGame returns null when getItem throws", () => {
		expect(() => loadGame(new ThrowingStorage())).not.toThrow();
		expect(loadGame(new ThrowingStorage())).toBeNull();
	});

	it("saveGame swallows quota errors", () => {
		expect(() => saveGame(freshGame(), new ThrowingStorage())).not.toThrow();
	});

	it("clearSave / preference writers swallow storage errors", () => {
		const storage = new ThrowingStorage();
		expect(() => clearSave(storage)).not.toThrow();
		expect(() => saveMuted(true, storage)).not.toThrow();
		expect(() => saveGraphics("enhanced", storage)).not.toThrow();
		expect(() => saveAiSpeed("fast", storage)).not.toThrow();
		expect(loadMuted(storage)).toBe(false);
		expect(loadGraphics(storage)).toBeNull();
		expect(loadAiSpeed(storage)).toBe("normal");
	});

	it("rejects a truncated save without throwing", () => {
		const storage = new MemoryStorage();
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 3, state: freshGame() }).slice(0, 40));
		expect(loadGame(storage)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});
});

describe("graphics persistence", () => {
	it("round-trips the graphics mode", () => {
		const storage = new MemoryStorage();
		expect(loadGraphics(storage)).toBeNull();
		saveGraphics("enhanced", storage);
		expect(storage.getItem(GRAPHICS_KEY)).toBe("enhanced");
		expect(loadGraphics(storage)).toBe("enhanced");
		saveGraphics("classic", storage);
		expect(loadGraphics(storage)).toBe("classic");
	});
	it("invalid values fall back to null and are removed", () => {
		const storage = new MemoryStorage();
		storage.setItem(GRAPHICS_KEY, "ultra");
		expect(loadGraphics(storage)).toBeNull();
		expect(storage.getItem(GRAPHICS_KEY)).toBeNull();
	});
});

describe("mute persistence", () => {
	it("round-trips the mute flag", () => {
		const storage = new MemoryStorage();
		expect(loadMuted(storage)).toBe(false);
		saveMuted(true, storage);
		expect(storage.getItem(MUTE_KEY)).toBe("1");
		expect(loadMuted(storage)).toBe(true);
		saveMuted(false, storage);
		expect(loadMuted(storage)).toBe(false);
	});
});
