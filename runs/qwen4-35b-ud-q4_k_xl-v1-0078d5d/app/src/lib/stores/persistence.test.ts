import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import {
	clearSave,
	loadGame,
	SAVE_KEY,
	SAVE_SCHEMA_VERSION,
	type SaveStorage,
	saveGame,
} from "./persistence";

/** In-memory SaveStorage double with optional failure injection. */
function createMemoryStorage(initial?: Record<string, string>): SaveStorage & {
	dump(): Record<string, string>;
} {
	const store: Record<string, string> = { ...initial };
	return {
		getItem: (key) => store[key] ?? null,
		setItem: (key, value) => {
			store[key] = value;
		},
		removeItem: (key) => {
			delete store[key];
		},
		dump: () => ({ ...store }),
	};
}

describe("persistence", () => {
	it("round-trips a game state through save and load", () => {
		const storage = createMemoryStorage();
		const game = createGame(3);
		game.players[0].credits = 432;
		game.players[1].position = 5;
		game.ownership[1] = { owner: 0, mortgaged: false, outposts: 2, starbase: false };
		game.log.push("P1 claimed Mercury for 60¢.");

		expect(saveGame(storage, game, "2026-01-01T00:00:00.000Z")).toBe(true);

		const result = loadGame(storage);
		expect(result.status).toBe("restored");
		if (result.status !== "restored") return;
		expect(result.state).toEqual(game);
	});

	it("wraps the state in a versioned envelope", () => {
		const storage = createMemoryStorage();
		saveGame(storage, createGame(2));
		const raw = storage.getItem(SAVE_KEY);
		expect(raw).not.toBeNull();
		const parsed = JSON.parse(raw ?? "{}") as { schema: number; savedAt: string };
		expect(parsed.schema).toBe(SAVE_SCHEMA_VERSION);
		expect(typeof parsed.savedAt).toBe("string");
	});

	it("reports empty when no save exists", () => {
		expect(loadGame(createMemoryStorage())).toEqual({ status: "empty" });
	});

	it("discards corrupt JSON and clears the bad entry", () => {
		const storage = createMemoryStorage({ [SAVE_KEY]: "{not valid json!!" });
		const result = loadGame(storage);
		expect(result.status).toBe("corrupt");
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("discards saves from an incompatible schema version", () => {
		const storage = createMemoryStorage({
			[SAVE_KEY]: JSON.stringify({
				schema: SAVE_SCHEMA_VERSION + 999,
				savedAt: "2026-01-01T00:00:00.000Z",
				state: createGame(2),
			}),
		});
		const result = loadGame(storage);
		expect(result.status).toBe("corrupt");
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("discards schema-valid envelopes with malformed game state", () => {
		const storage = createMemoryStorage({
			[SAVE_KEY]: JSON.stringify({
				schema: SAVE_SCHEMA_VERSION,
				savedAt: "2026-01-01T00:00:00.000Z",
				state: { playerCount: 2, players: "not-a-roster" },
			}),
		});
		expect(loadGame(storage).status).toBe("corrupt");
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("survives a storage adapter that always throws", () => {
		const hostile: SaveStorage = {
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
		expect(saveGame(hostile, createGame(2))).toBe(false);
		expect(loadGame(hostile)).toEqual({ status: "empty" });
		expect(() => clearSave(hostile)).not.toThrow();
	});

	it("clearSave removes the stored entry", () => {
		const storage = createMemoryStorage();
		saveGame(storage, createGame(2));
		clearSave(storage);
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});
});
