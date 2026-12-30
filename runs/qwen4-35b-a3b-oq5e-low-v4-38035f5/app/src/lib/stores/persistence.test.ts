/**
 * M4/M6/M7 persistence unit tests — save round-trip, v1→v3 and v2→v3 lossless
 * migration, corrupt/incompatible-save handling, RNG-snapshot nullability, AI seat
 * configs, AI speed preference, and mute persistence. The module is SSR-guarded,
 * so the tests install a minimal `window.localStorage` shim (node environment has
 * no DOM).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import {
	AI_SPEED_KEY,
	clearSave,
	LEGACY_SAVE_KEY_V1,
	LEGACY_SAVE_KEY_V2,
	lastPersistenceFailure,
	loadAiSpeed,
	loadMuted,
	loadSave,
	MUTE_KEY,
	SAVE_KEY,
	SAVE_VERSION,
	saveAiSpeed,
	saveGame,
	saveMuted,
} from "./persistence";

class MemoryStorage implements Storage {
	private map = new Map<string, string>();
	get length(): number {
		return this.map.size;
	}
	key(index: number): string | null {
		return [...this.map.keys()][index] ?? null;
	}
	getItem(key: string): string | null {
		return this.map.get(key) ?? null;
	}
	setItem(key: string, value: string): void {
		this.map.set(key, value);
	}
	removeItem(key: string): void {
		this.map.delete(key);
	}
	clear(): void {
		this.map.clear();
	}
}

function installStorage(): MemoryStorage {
	const storage = new MemoryStorage();
	(globalThis as unknown as { window: { localStorage: Storage } }).window = {
		localStorage: storage,
	};
	return storage;
}

/** Parse a stored payload into a typed record (unknown → checked cast). */
function parseStored(raw: string): Record<string, unknown> {
	const parsed: unknown = JSON.parse(raw);
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		return {};
	}
	return parsed as Record<string, unknown>;
}

beforeEach(() => {
	installStorage();
});

afterEach(() => {
	delete (globalThis as unknown as { window?: unknown }).window;
});

describe("saveGame / loadSave round-trip", () => {
	it("persists and restores a full match with RNG snapshots", () => {
		const state = createGame(2);
		saveGame(state, { dice: 12345, deck: -98765, ai: null }, false, [
			{ controller: "human", profile: "conservative" },
			{ controller: "ai", profile: "aggressive" },
		]);
		const save = loadSave();
		expect(save).not.toBeNull();
		expect(save?.version).toBe(SAVE_VERSION);
		expect(save?.state).toEqual(state);
		expect(save?.diceRngState).toBe(12345);
		expect(save?.deckRngState).toBe(-98765);
		expect(save?.aiRngState).toBeNull();
		expect(save?.seats).toEqual([
			{ controller: "human", profile: "conservative" },
			{ controller: "ai", profile: "aggressive" },
		]);
		expect(save?.victoryAcked).toBe(false);
		expect(typeof save?.savedAt).toBe("number");
	});

	it("accepts null RNG snapshots (unseeded matches resume on Math.random)", () => {
		const state = createGame(3);
		saveGame(state, { dice: null, deck: null, ai: null }, true, [
			{ controller: "human", profile: "conservative" },
			{ controller: "human", profile: "conservative" },
			{ controller: "ai", profile: "conservative" },
		]);
		const save = loadSave();
		expect(save).not.toBeNull();
		expect(save?.diceRngState).toBeNull();
		expect(save?.victoryAcked).toBe(true);
		expect(save?.seats[2]?.controller).toBe("ai");
	});

	it("latest save wins (every transition overwrites)", () => {
		const first = createGame(2);
		const second = { ...createGame(2), round: 7 };
		saveGame(first, { dice: null, deck: null, ai: null }, false, [
			{ controller: "human", profile: "conservative" },
			{ controller: "human", profile: "conservative" },
		]);
		saveGame(second, { dice: null, deck: null, ai: null }, false, [
			{ controller: "human", profile: "conservative" },
			{ controller: "human", profile: "conservative" },
		]);
		expect(loadSave()?.state.round).toBe(7);
	});
});

describe("v1/v2 → v3 lossless migration (M7)", () => {
	/** A concrete legacy v1 payload: real createGame state (minus the v3 session
	 * fields a true v1 save never had), v1 envelope, no seat/AI fields. */
	function legacyV1Fixture(playerCount: 2 | 3 | 4): string {
		const legacyState = createGame(playerCount) as unknown as Record<string, unknown>;
		delete legacyState.auction;
		delete legacyState.trade;
		const payload = {
			version: 1,
			savedAt: 1_730_000_000_000,
			victoryAcked: true,
			diceRngState: 424242,
			deckRngState: null,
			state: legacyState,
		};
		return JSON.stringify(payload);
	}

	/** A concrete legacy v2 payload: seats + AI stream, state without v3 fields. */
	function legacyV2Fixture(playerCount: 2 | 3 | 4): string {
		const legacyState = createGame(playerCount) as unknown as Record<string, unknown>;
		delete legacyState.auction;
		delete legacyState.trade;
		const seats = Array.from({ length: playerCount }, (_, index) => ({
			controller: index === 0 ? "human" : "ai",
			profile: index === 0 ? "conservative" : "aggressive",
		}));
		const payload = {
			version: 2,
			savedAt: 1_731_000_000_000,
			victoryAcked: false,
			diceRngState: null,
			deckRngState: 987654,
			aiRngState: 5551212,
			seats,
			state: legacyState,
		};
		return JSON.stringify(payload);
	}

	it("migrates a concrete v1 save: all seats Human, progress intact, keys swapped", () => {
		const storage = installStorage();
		const fixture = legacyV1Fixture(3);
		storage.setItem(LEGACY_SAVE_KEY_V1, fixture);

		const save = loadSave();
		expect(save).not.toBeNull();
		expect(save?.version).toBe(SAVE_VERSION);
		// Lossless: every v1 field survives; the v3 session fields default to null.
		const fixtureState = parseStored(fixture).state as Record<string, unknown>;
		expect(save?.state).toEqual({ ...fixtureState, auction: null, trade: null });
		expect(save?.savedAt).toBe(1_730_000_000_000);
		expect(save?.victoryAcked).toBe(true);
		expect(save?.diceRngState).toBe(424242);
		expect(save?.deckRngState).toBeNull();
		expect(save?.aiRngState).toBeNull();
		// Legacy seats default to Human.
		expect(save?.seats).toHaveLength(3);
		for (const seat of save?.seats ?? []) {
			expect(seat.controller).toBe("human");
		}
		// The legacy key is REMOVED (no resurrection after New Game) and the
		// migrated payload is re-written under the v3 key.
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).not.toBeNull();
		const written = parseStored(storage.getItem(SAVE_KEY) ?? "{}");
		expect(written.version).toBe(SAVE_VERSION);
	});

	it("migrates a concrete v2 save: seats + AI stream survive, session fields injected", () => {
		const storage = installStorage();
		const fixture = legacyV2Fixture(3);
		storage.setItem(LEGACY_SAVE_KEY_V2, fixture);

		const save = loadSave();
		expect(save).not.toBeNull();
		expect(save?.version).toBe(SAVE_VERSION);
		const fixtureState = parseStored(fixture).state as Record<string, unknown>;
		expect(save?.state).toEqual({ ...fixtureState, auction: null, trade: null });
		expect(save?.aiRngState).toBe(5551212);
		expect(save?.deckRngState).toBe(987654);
		expect(save?.seats).toEqual([
			{ controller: "human", profile: "conservative" },
			{ controller: "ai", profile: "aggressive" },
			{ controller: "ai", profile: "aggressive" },
		]);
		expect(storage.getItem(LEGACY_SAVE_KEY_V2)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).not.toBeNull();
	});

	it("a second load reads the migrated v3 key (migration is idempotent)", () => {
		const storage = installStorage();
		storage.setItem(LEGACY_SAVE_KEY_V1, legacyV1Fixture(2));
		const first = loadSave();
		const second = loadSave();
		expect(second?.state).toEqual(first?.state);
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
	});

	it("corrupt legacy saves drop gracefully and remove the legacy key", () => {
		const storage = installStorage();
		storage.setItem(LEGACY_SAVE_KEY_V1, "{{{ truncated");
		expect(loadSave()).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();

		storage.setItem(
			LEGACY_SAVE_KEY_V1,
			JSON.stringify({ version: 1, savedAt: 1, victoryAcked: false, state: { players: [] } }),
		);
		expect(loadSave()).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("v3 saves with invalid seat configs are dropped", () => {
		const storage = installStorage();
		const state = createGame(2);
		for (const seats of [
			undefined,
			[{ controller: "human", profile: "conservative" }],
			[
				{ controller: "human", profile: "conservative" },
				{ controller: "robot", profile: "aggressive" },
			],
			[
				{ controller: "ai", profile: "bold" },
				{ controller: "ai", profile: "aggressive" },
			],
		]) {
			storage.setItem(
				SAVE_KEY,
				JSON.stringify({
					version: SAVE_VERSION,
					savedAt: 1,
					victoryAcked: false,
					diceRngState: null,
					deckRngState: null,
					aiRngState: null,
					seats,
					state,
				}),
			);
			expect(loadSave()).toBeNull();
			expect(storage.getItem(SAVE_KEY)).toBeNull();
		}
	});

	it("v3 saves with malformed auction/trade session fields are dropped", () => {
		const storage = installStorage();
		const state = createGame(2);
		for (const session of [
			{ ...state, auction: 5, trade: null },
			{ ...state, auction: null, trade: "pending" },
		]) {
			storage.setItem(
				SAVE_KEY,
				JSON.stringify({
					version: SAVE_VERSION,
					savedAt: 1,
					victoryAcked: false,
					diceRngState: null,
					deckRngState: null,
					aiRngState: null,
					seats: [
						{ controller: "human", profile: "conservative" },
						{ controller: "human", profile: "conservative" },
					],
					state: session,
				}),
			);
			expect(loadSave()).toBeNull();
			expect(storage.getItem(SAVE_KEY)).toBeNull();
		}
	});
});

describe("corrupt & incompatible saves", () => {
	it("drops unparseable JSON and removes the key", () => {
		const storage = installStorage();
		storage.setItem(SAVE_KEY, "{{{ not json");
		expect(loadSave()).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		expect(lastPersistenceFailure()).toBeNull();
	});

	it("drops saves from a future schema version", () => {
		const storage = installStorage();
		const state = createGame(2);
		for (const version of [SAVE_VERSION + 1, 999]) {
			storage.setItem(
				SAVE_KEY,
				JSON.stringify({
					version,
					savedAt: 1,
					victoryAcked: false,
					diceRngState: null,
					deckRngState: null,
					state,
				}),
			);
			expect(loadSave()).toBeNull();
			expect(storage.getItem(SAVE_KEY)).toBeNull();
		}
	});

	// M8 hardening (docs/9 §3): every corrupt/truncated/incompatible fixture must
	// resolve to a clean drop-to-fresh — never throw, never leave a half-read key.
	it("drops truncated, null, and non-object payloads without throwing", () => {
		const storage = installStorage();
		const valid = JSON.stringify({
			version: SAVE_VERSION,
			savedAt: 1,
			victoryAcked: false,
			diceRngState: null,
			deckRngState: null,
			aiRngState: null,
			seats: [
				{ controller: "human", profile: "conservative" },
				{ controller: "human", profile: "conservative" },
			],
			state: createGame(2),
		});
		const fixtures = [
			valid.slice(0, Math.floor(valid.length / 2)), // truncated mid-payload
			"null",
			"[]",
			"42",
			'"x-space"',
			"",
			"{not json at all",
			JSON.stringify({ version: SAVE_VERSION }), // envelope without a state
		];
		for (const fixture of fixtures) {
			storage.setItem(SAVE_KEY, fixture);
			expect(loadSave()).toBeNull();
			expect(storage.getItem(SAVE_KEY)).toBeNull();
		}
	});

	it("drops legacy v1/v2 saves with non-object or truncated payloads", () => {
		const storage = installStorage();
		for (const legacyKey of [LEGACY_SAVE_KEY_V1, LEGACY_SAVE_KEY_V2]) {
			for (const fixture of ["null", "[]", "{{{", ""]) {
				storage.setItem(legacyKey, fixture);
				expect(loadSave()).toBeNull();
				expect(storage.getItem(legacyKey)).toBeNull();
				expect(storage.getItem(SAVE_KEY)).toBeNull();
			}
		}
	});

	it("drops structurally invalid game states", () => {
		const storage = installStorage();
		for (const bad of [
			{
				version: SAVE_VERSION,
				savedAt: 1,
				victoryAcked: false,
				diceRngState: null,
				deckRngState: null,
				state: { players: "nope" },
			},
			{
				version: SAVE_VERSION,
				savedAt: 1,
				victoryAcked: false,
				diceRngState: null,
				deckRngState: null,
				state: { ...createGame(2), ownership: null },
			},
			{
				version: SAVE_VERSION,
				savedAt: 1,
				victoryAcked: "yes",
				diceRngState: null,
				deckRngState: null,
				state: createGame(2),
			},
			{
				version: SAVE_VERSION,
				savedAt: 1,
				victoryAcked: false,
				diceRngState: "12",
				deckRngState: null,
				state: createGame(2),
			},
		]) {
			storage.setItem(SAVE_KEY, JSON.stringify(bad));
			expect(loadSave()).toBeNull();
			expect(storage.getItem(SAVE_KEY)).toBeNull();
		}
	});

	it("clearSave removes the v3 key and every legacy key", () => {
		const storage = installStorage();
		saveGame(createGame(2), { dice: null, deck: null, ai: null }, false, []);
		storage.setItem(LEGACY_SAVE_KEY_V1, "stale legacy payload");
		storage.setItem(LEGACY_SAVE_KEY_V2, "stale legacy payload");
		clearSave();
		expect(loadSave()).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY_V2)).toBeNull();
	});
});

describe("AI speed preference (M6)", () => {
	it("defaults to Normal and round-trips the persisted mode", () => {
		expect(loadAiSpeed()).toBe("normal");
		saveAiSpeed("fast");
		expect(loadAiSpeed()).toBe("fast");
		saveAiSpeed("normal");
		expect(loadAiSpeed()).toBe("normal");
	});

	it("drops corrupt values back to Normal", () => {
		const storage = installStorage();
		storage.setItem(AI_SPEED_KEY, "hyperdrive");
		expect(loadAiSpeed()).toBe("normal");
		expect(storage.getItem(AI_SPEED_KEY)).toBeNull();
	});
});

describe("mute preference", () => {
	it("defaults audible and round-trips the persisted flag", () => {
		expect(loadMuted()).toBe(false);
		saveMuted(true);
		expect(loadMuted()).toBe(true);
		saveMuted(false);
		expect(loadMuted()).toBe(false);
		expect(loadMuted()).toBe(false);
	});

	it("treats any non-'true' value as audible", () => {
		const storage = installStorage();
		storage.setItem(MUTE_KEY, "yes");
		expect(loadMuted()).toBe(false);
	});
});

describe("SSR guard", () => {
	it("degrades silently without a window (prerender)", () => {
		delete (globalThis as unknown as { window?: unknown }).window;
		expect(loadSave()).toBeNull();
		expect(loadMuted()).toBe(false);
		expect(lastPersistenceFailure()).toBeNull();
		// Writes are no-ops, never throws.
		saveGame(createGame(2), { dice: null, deck: null, ai: null }, false, []);
		saveMuted(true);
		saveAiSpeed("fast");
		clearSave();
	});
});
