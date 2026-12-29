import { describe, expect, it } from "vitest";
import { createGame, passProperty, rollDiceAndMove } from "$lib/engine/game";
import { migrateV1State, migrateV2State } from "./migration";
import {
	clearSavedGame,
	LEGACY_SAVE_KEY,
	LEGACY_SAVE_VERSION,
	loadSavedGame,
	SAVE_KEY,
	SAVE_VERSION,
	saveGame,
	V2_SAVE_KEY,
	V2_SAVE_VERSION,
	validateSavedState,
} from "./persistence";

function fakeStorage() {
	const map = new Map<string, string>();
	return {
		getItem: (key: string) => map.get(key) ?? null,
		setItem: (key: string, value: string) => void map.set(key, value),
		removeItem: (key: string) => void map.delete(key),
		map,
	};
}

describe("persistence", () => {
	it("round-trips a fresh game", () => {
		const storage = fakeStorage();
		const state = createGame(2, { rng: () => 0.5 });
		expect(saveGame(state, storage)).toBe(true);
		const loaded = loadSavedGame(storage);
		expect(loaded.status).toBe("ok");
		if (loaded.status === "ok") expect(loaded.state).toEqual(state);
	});

	it("round-trips a mid-turn pending-action state exactly", () => {
		const storage = fakeStorage();
		let state = createGame(2, { rng: () => 0.5 });
		state = rollDiceAndMove(
			state,
			() => 1 / 12,
			() => 0.5,
		); // 1+1 -> Venus, buy pending
		expect(state.pendingAction?.type).toBe("buy");
		expect(saveGame(state, storage)).toBe(true);
		const loaded = loadSavedGame(storage);
		expect(loaded.status).toBe("ok");
		if (loaded.status === "ok") expect(loaded.state).toEqual(state);
	});

	it("round-trips a winner state", () => {
		// Synthetic winner flag on a fresh game whose decks are untouched
		// (deck conservation holds).
		const storage = fakeStorage();
		const state = { ...createGame(2, { rng: () => 0.5 }), winnerId: 0 as const };
		expect(saveGame(state, storage)).toBe(true);
		const loaded = loadSavedGame(storage);
		expect(loaded.status).toBe("ok");
		if (loaded.status === "ok") expect(loaded.state.winnerId).toBe(0);
	});

	it("returns none when empty and corrupt for bad JSON, then discards the key", () => {
		const storage = fakeStorage();
		expect(loadSavedGame(storage)).toEqual({ status: "none" });
		storage.setItem(SAVE_KEY, "{not json");
		expect(loadSavedGame(storage)).toEqual({ status: "corrupt" });
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	it("rejects a wrong schema version", () => {
		const storage = fakeStorage();
		storage.setItem(
			SAVE_KEY,
			JSON.stringify({
				version: SAVE_VERSION + 99,
				savedAt: 0,
				state: createGame(2, { rng: () => 0.5 }),
			}),
		);
		expect(loadSavedGame(storage)).toEqual({ status: "corrupt" });
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	it("rejects malformed states without throwing", () => {
		const state = createGame(2, { rng: () => 0.5 });
		expect(validateSavedState(null)).toBeNull();
		expect(validateSavedState({})).toBeNull();
		expect(validateSavedState({ ...state, players: state.players.slice(0, 1) })).toBeNull();
		expect(
			validateSavedState({
				...state,
				players: [{ ...state.players[0], position: 99 }, state.players[1]],
			}),
		).toBeNull();
		expect(validateSavedState({ ...state, lastRoll: [0, 7] })).toBeNull();
		expect(validateSavedState({ ...state, logSeq: 5 })).toBeNull();
		const dupDeck = {
			...state,
			decks: {
				...state.decks,
				"cosmic-anomaly": {
					drawPile: [
						state.decks["cosmic-anomaly"].drawPile[0],
						...state.decks["cosmic-anomaly"].drawPile,
					],
					discardPile: [],
				},
			},
		};
		expect(validateSavedState(dupDeck)).toBeNull();
		expect(
			validateSavedState({
				...state,
				pendingAction: { type: "takeover", playerId: 0, creditorId: 1, index: 1, amount: 999 },
			}),
		).toBeNull();
	});

	it("never throws on hostile storage", () => {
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
		expect(loadSavedGame(hostile)).toEqual({ status: "none" });
		expect(saveGame(createGame(2, { rng: () => 0.5 }), hostile)).toBe(false);
		expect(() => clearSavedGame(hostile)).not.toThrow();
	});

	/** Concrete legacy v1 fixture: a real mid-turn save with seat fields stripped. */
	function legacyV1Fixture() {
		let state = createGame(2, { rng: () => 0.5 });
		state = rollDiceAndMove(
			state,
			() => 1 / 12,
			() => 0.5,
		); // 1+1 -> Venus, buy pending
		expect(state.pendingAction?.type).toBe("buy");
		const legacy = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
		legacy.players = (legacy.players as Record<string, unknown>[]).map((p) => {
			const rest = { ...p };
			delete rest.controller;
			delete rest.aiProfile;
			return rest;
		});
		return legacy;
	}

	it("migrates a legacy v1 save losslessly: seats default to Human, pending preserved", () => {
		const storage = fakeStorage();
		storage.setItem(
			LEGACY_SAVE_KEY,
			JSON.stringify({ version: LEGACY_SAVE_VERSION, savedAt: 42, state: legacyV1Fixture() }),
		);
		const loaded = loadSavedGame(storage);
		expect(loaded.status).toBe("ok");
		if (loaded.status === "ok") {
			expect(loaded.state.players.map((p) => [p.controller, p.aiProfile])).toEqual([
				["human", null],
				["human", null],
			]);
			expect(loaded.state.pendingAction?.type).toBe("buy");
			expect(loaded.state.round).toBe(1);
			expect(loaded.state.decks["cosmic-anomaly"].drawPile.length).toBeGreaterThan(0);
		}
		// Migration persists v3 and drops the legacy key.
		expect(storage.map.has(LEGACY_SAVE_KEY)).toBe(false);
		expect(storage.map.has(V2_SAVE_KEY)).toBe(false);
		const rewritten = JSON.parse(storage.map.get(SAVE_KEY) ?? "{}") as Record<string, unknown>;
		expect(rewritten.version).toBe(3);
		expect(rewritten.version).toBe(SAVE_VERSION);
		// The migrated save round-trips as a normal v3 save.
		expect(loadSavedGame(storage).status).toBe("ok");
	});

	it("migrates a v2 save losslessly to v3: pendingTrade added, seats preserved", () => {
		const storage = fakeStorage();
		let state = createGame(2, {
			rng: () => 0.5,
			players: [
				{ name: "Ada", color: "#22d3ee", icon: "rocket" },
				{
					name: "Bo",
					color: "#f472b6",
					icon: "satellite",
					controller: "ai",
					aiProfile: "aggressive",
				},
			],
		});
		state = rollDiceAndMove(
			state,
			() => 1 / 12,
			() => 0.5,
		); // buy pending
		const v2 = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
		delete v2.pendingTrade;
		storage.setItem(
			V2_SAVE_KEY,
			JSON.stringify({ version: V2_SAVE_VERSION, savedAt: 7, state: v2 }),
		);
		const loaded = loadSavedGame(storage);
		expect(loaded.status).toBe("ok");
		if (loaded.status === "ok") {
			expect(loaded.state.pendingTrade).toBeNull();
			expect(loaded.state.pendingAction?.type).toBe("buy");
			expect(loaded.state.players[1]).toMatchObject({ controller: "ai", aiProfile: "aggressive" });
		}
		expect(storage.map.has(V2_SAVE_KEY)).toBe(false);
		const rewritten = JSON.parse(storage.map.get(SAVE_KEY) ?? "{}") as Record<string, unknown>;
		expect(rewritten.version).toBe(3);
	});

	it("migrateV2State only adds pendingTrade", () => {
		const state = createGame(2, { rng: () => 0.5 });
		const stripped = { ...state } as Record<string, unknown>;
		delete stripped.pendingTrade;
		const migrated = migrateV2State(stripped) as Record<string, unknown>;
		expect(migrated.pendingTrade).toBeNull();
		expect(migrated.players).toEqual(state.players);
		expect(migrateV2State(null)).toBeNull();
	});

	it("round-trips an in-flight auction and a pending trade exactly", () => {
		const storage = fakeStorage();
		const auction = passProperty(rollDiceAndMove(createGame(3, { rng: () => 0.5 }), () => 1 / 12));
		expect(auction.pendingAction?.type).toBe("auction");
		expect(saveGame(auction, storage)).toBe(true);
		const loadedAuction = loadSavedGame(storage);
		expect(loadedAuction.status).toBe("ok");
		if (loadedAuction.status === "ok") expect(loadedAuction.state).toEqual(auction);
		const traded = {
			...createGame(2, { rng: () => 0.5 }),
			ownership: {
				2: { ownerId: 0 as const, outposts: 0 as const, starbase: false, mortgaged: false },
			},
			pendingTrade: {
				proposerId: 0 as const,
				recipientId: 1 as const,
				proposerCredits: 0,
				recipientCredits: 60,
				proposerIndices: [2],
				recipientIndices: [],
				proposerThrusters: 0,
				recipientThrusters: 0,
			},
		};
		expect(saveGame(traded, storage)).toBe(true);
		const loadedTrade = loadSavedGame(storage);
		expect(loadedTrade.status).toBe("ok");
		if (loadedTrade.status === "ok") expect(loadedTrade.state).toEqual(traded);
	});

	it("validateSavedState rejects malformed auction and trade pendings", () => {
		const auction = passProperty(rollDiceAndMove(createGame(3, { rng: () => 0.5 }), () => 1 / 12));
		const pending = auction.pendingAction;
		if (pending?.type !== "auction") throw new Error("fixture");
		expect(
			validateSavedState({ ...auction, pendingAction: { ...pending, currentBidderId: 0 } }),
		).toBeNull();
		expect(
			validateSavedState({ ...auction, pendingAction: { ...pending, openingBid: 999 } }),
		).toBeNull();
		expect(
			validateSavedState({ ...auction, pendingAction: { ...pending, activeBidders: [0, 1, 2] } }),
		).toBeNull();
		const traded = {
			...createGame(2, { rng: () => 0.5 }),
			ownership: {
				2: { ownerId: 0 as const, outposts: 0 as const, starbase: false, mortgaged: false },
			},
			pendingTrade: {
				proposerId: 0 as const,
				recipientId: 1 as const,
				proposerCredits: 0,
				recipientCredits: 60,
				proposerIndices: [2],
				recipientIndices: [],
				proposerThrusters: 0,
				recipientThrusters: 0,
			},
		};
		expect(validateSavedState(traded)).not.toBeNull();
		expect(
			validateSavedState({
				...traded,
				pendingTrade: { ...traded.pendingTrade, proposerIndices: [5] },
			}),
		).toBeNull();
		expect(
			validateSavedState({
				...traded,
				pendingTrade: { ...traded.pendingTrade, proposerIndices: [], recipientCredits: 0 },
			}),
		).toBeNull();
		// Missing / null / non-array index lists (and missing thruster counts)
		// must be rejected as corrupt, never throw on a dereference.
		const malformedTrades: Record<string, unknown>[] = [
			{ ...traded.pendingTrade, proposerIndices: undefined },
			{ ...traded.pendingTrade, recipientIndices: undefined },
			{ ...traded.pendingTrade, proposerIndices: null, recipientIndices: null },
			{ ...traded.pendingTrade, proposerIndices: 2 },
			{ ...traded.pendingTrade, proposerThrusters: undefined },
			{ ...traded.pendingTrade, recipientThrusters: "1" },
		];
		for (const pendingTrade of malformedTrades) {
			expect(() => validateSavedState({ ...traded, pendingTrade })).not.toThrow();
			expect(validateSavedState({ ...traded, pendingTrade })).toBeNull();
		}
	});

	it("loadSavedGame discards a v3 save whose pendingTrade omits the index lists", () => {
		const storage = fakeStorage();
		const state = {
			...createGame(2, { rng: () => 0.5 }),
			pendingTrade: {
				proposerId: 0,
				recipientId: 1,
				proposerCredits: 10,
				recipientCredits: 0,
				proposerThrusters: 0,
				recipientThrusters: 0,
			},
		};
		storage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state }));
		let result: ReturnType<typeof loadSavedGame> | undefined;
		expect(() => {
			result = loadSavedGame(storage);
		}).not.toThrow();
		if (result === undefined) throw new Error("loadSavedGame did not return");
		expect(result).toEqual({ status: "corrupt" });
		expect(storage.map.has(SAVE_KEY)).toBe(false);
	});

	it("corrupt v3 never falls back to a stale v2 or v1 save", () => {
		const storage = fakeStorage();
		storage.setItem(
			V2_SAVE_KEY,
			JSON.stringify({ version: 2, savedAt: 0, state: createGame(2, { rng: () => 0.5 }) }),
		);
		storage.setItem(
			LEGACY_SAVE_KEY,
			JSON.stringify({ version: 1, savedAt: 0, state: legacyV1Fixture() }),
		);
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 99, savedAt: 0, state: {} }));
		expect(loadSavedGame(storage)).toEqual({ status: "corrupt" });
		expect(storage.map.has(SAVE_KEY)).toBe(false);
		expect(storage.map.has(V2_SAVE_KEY)).toBe(false);
		expect(storage.map.has(LEGACY_SAVE_KEY)).toBe(false);
	});

	it("migrateV1State injects only seat fields", () => {
		const fixture = legacyV1Fixture();
		const migrated = migrateV1State(fixture) as {
			players: Record<string, unknown>[];
			pendingAction: unknown;
		};
		expect(migrated.players).toHaveLength(2);
		for (const player of migrated.players) {
			expect(player.controller).toBe("human");
			expect(player.aiProfile).toBeNull();
		}
		expect(migrated.pendingAction).toEqual(fixture.pendingAction);
		expect(migrateV1State(null)).toBeNull();
	});

	it("rejects corrupt legacy saves and future-version saves without resurrecting stale v1", () => {
		const storage = fakeStorage();
		storage.setItem(LEGACY_SAVE_KEY, "{truncated");
		expect(loadSavedGame(storage)).toEqual({ status: "corrupt" });
		expect(storage.map.has(LEGACY_SAVE_KEY)).toBe(false);
		// A future-version save must not fall back to a stale v1 save.
		storage.setItem(
			LEGACY_SAVE_KEY,
			JSON.stringify({ version: 1, savedAt: 0, state: legacyV1Fixture() }),
		);
		storage.setItem(SAVE_KEY, JSON.stringify({ version: 99, savedAt: 0, state: {} }));
		expect(loadSavedGame(storage)).toEqual({ status: "corrupt" });
		expect(storage.map.has(SAVE_KEY)).toBe(false);
		expect(storage.map.has(LEGACY_SAVE_KEY)).toBe(false);
	});

	it("validateSavedState rejects v2 seat metadata violations", () => {
		const state = createGame(2, { rng: () => 0.5 });
		const aiWithoutProfile = {
			...state,
			players: [{ ...state.players[0], controller: "ai" }, state.players[1]],
		};
		expect(validateSavedState(aiWithoutProfile)).toBeNull();
		const humanWithProfile = {
			...state,
			players: [{ ...state.players[0], aiProfile: "aggressive" }, state.players[1]],
		};
		expect(validateSavedState(humanWithProfile)).toBeNull();
		const aiWithProfile = {
			...state,
			players: [
				{ ...state.players[0], controller: "ai", aiProfile: "aggressive" },
				state.players[1],
			],
		};
		expect(validateSavedState(aiWithProfile)).not.toBeNull();
	});

	it("clearSavedGame removes the save", () => {
		const storage = fakeStorage();
		saveGame(createGame(2, { rng: () => 0.5 }), storage);
		clearSavedGame(storage);
		expect(loadSavedGame(storage)).toEqual({ status: "none" });
	});
});
