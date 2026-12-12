import { describe, expect, it } from "vitest";
import { BLACK_HOLE_INDEX, BOARD_ID, ENGINE_SCHEMA_VERSION } from "$lib/engine/board";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import { createGameSession } from "./game.svelte";
import { createPersistence, MemoryStorage, reviveSave, reviveState, SAVE_KEY } from "./persist";

/** A `Storage` that always throws, like a locked-down private window. */
const hostile = {
	getItem(): string | null {
		throw new Error("denied");
	},
	setItem(): void {
		throw new Error("denied");
	},
	removeItem(): void {
		throw new Error("denied");
	},
};

describe("persistence: the auto-save file", () => {
	it("round-trips a live match through JSON exactly", () => {
		const state = createGame(4, { startCredits: 1200 });
		const shelf = createPersistence(new MemoryStorage());

		shelf.write(state);
		expect(shelf.read()).toEqual(state);
	});

	it("refuses to trust a save written by a different engine or board", () => {
		const state = createGame(2);
		const storage = new MemoryStorage();
		const shelf = createPersistence(storage);

		// A save from an older schema (or a foreign board) is junk data.
		storage.setItem(
			SAVE_KEY,
			JSON.stringify({ v: ENGINE_SCHEMA_VERSION - 1, boardId: BOARD_ID, state }),
		);
		expect(shelf.read()).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull(); // junk gets dropped, not carried

		storage.setItem(
			SAVE_KEY,
			JSON.stringify({ v: ENGINE_SCHEMA_VERSION, boardId: "other", state }),
		);
		expect(shelf.read()).toBeNull();
	});

	it("treats corrupt JSON and nonsense shapes as no save at all", () => {
		// A tab that died mid-write leaves exactly this kind of scrap behind.
		expect(reviveSave('{"v":2,"boardId":"co')).toBeNull();
		expect(reviveSave("null")).toBeNull();
		expect(reviveSave('"a string"')).toBeNull();
		expect(
			reviveSave(JSON.stringify({ v: ENGINE_SCHEMA_VERSION, state: createGame(2) })),
		).toBeNull(); // no boardId → junk
	});

	it("rejects states whose shape could crash a turn", () => {
		const good = createGame(2);

		expect(reviveState(structuredClone(good))).not.toBeNull();
		expect(reviveState({ ...structuredClone(good), currentPlayerIndex: 5 })).toBeNull();
		expect(reviveState({ ...structuredClone(good), players: [] })).toBeNull();
		expect(
			reviveState({ ...structuredClone(good), players: [{ id: "P1" } /* no credits… */] }),
		).toBeNull();
		expect(
			reviveState({
				...structuredClone(good),
				holdings: [{ index: 99, ownerId: "P1", builds: 0, tier: "bare", mortgaged: false }],
			}),
		).toBeNull();
	});

	it("shrugs at a storage layer that throws instead of crashing the game", () => {
		const shelf = createPersistence(hostile);

		expect(() => shelf.write(createGame(2))).not.toThrow();
		expect(shelf.read()).toBeNull();
		expect(() => shelf.clear()).not.toThrow();

		const empty = createPersistence(undefined);
		expect(empty.read()).toBeNull();
	});
});

describe("persistence: the session auto-save hook", () => {
	it("rewrites the save after every state transition", () => {
		const shelf = createPersistence(new MemoryStorage());
		const session = createGameSession({
			script: [3, 3, 4, 4, 5, 5, 6, 6],
			persistence: shelf,
		});

		session.roll();
		const saved = shelf.read();
		expect(saved).not.toBeNull();
		expect(saved?.phase).toBe("turn-resolved");
		expect(saved?.lastRoll).toEqual(session.state.lastRoll);

		session.handOver();
		expect(shelf.read()?.phase).toBe("awaiting-roll");
	});

	it("resumes exactly where the previous reload left off", () => {
		const shelf = createPersistence(new MemoryStorage());
		const first = createGameSession({
			script: [3, 3, 4, 4, 2, 2],
			playerCount: 2,
			persistence: shelf,
		});

		first.roll();
		first.handOver();
		first.roll();

		const midTurn = createGameSession({ persistence: shelf, playerCount: 2 });
		expect(midTurn.resumed).toBe(true);
		expect(midTurn.state.turn).toBe(first.state.turn);
		expect(midTurn.state.phase).toBe(first.state.phase);
		expect(midTurn.state.currentPlayerIndex).toBe(first.state.currentPlayerIndex);
		expect(midTurn.state.players.map((ship) => ship.position)).toEqual(
			first.state.players.map((ship) => ship.position),
		);
	});

	it("re-deals on demand and keeps the shelf pointing at the live match", () => {
		const shelf = createPersistence(new MemoryStorage());
		const session = createGameSession({ persistence: shelf, playerCount: 2 });

		session.roll();
		expect(shelf.read()?.phase).toBe("turn-resolved");

		// "Start New Game" from the resume prompt: the old save is overwritten,
		// so a reload can never offer the abandoned match back.
		session.restart(2);
		const saved = shelf.read();
		expect(saved?.turn).toBe(1);
		expect(saved?.phase).toBe("awaiting-roll");
	});

	it("keeps a seeded or scripted replay out of the player's save file", () => {
		const storage = new MemoryStorage();

		// No `persistence` injected: the deterministic source never auto-saves.
		const replay = createGameSession({ seed: 4242 });
		replay.roll();
		expect(replay.resumed).toBe(false);

		// An explicit `null` is the "switch persistence off" switch.
		const off = createGameSession({ script: [2, 2], persistence: null });
		off.roll();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("still drives the engine with a dead-end state restored", () => {
		// A save whose acting ship stands in the Event Horizon mid-turn: the
		// restored state must be playable, not just parseable.
		const shelf = createPersistence(new MemoryStorage());
		const base = createGame(2);
		const trapped: GameState = {
			...base,
			players: base.players.map((ship, index) =>
				index === 0
					? { ...ship, inBlackHole: true, position: BLACK_HOLE_INDEX, blackHoleTurns: 1 }
					: ship,
			),
		};
		shelf.write(structuredClone(trapped));

		const session = createGameSession({ persistence: shelf });
		expect(session.resumed).toBe(true);
		expect(() => session.roll()).not.toThrow();
	});
});
