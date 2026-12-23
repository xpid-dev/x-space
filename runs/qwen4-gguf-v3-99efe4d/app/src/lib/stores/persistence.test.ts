/**
 * Persistence unit tests (M4): round-trips, corrupt/incompatible decay, and
 * the independence of the mute preference. All storage is faked — the suite
 * runs headless with no localStorage and no timers.
 */
import { describe, expect, it } from "vitest";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import legacyV1SaveFixture from "../../../tests/fixtures/legacy-v1-save.json";
import legacyV2SaveFixture from "../../../tests/fixtures/legacy-v2-save.json";
import {
	AI_SPEED_KEY,
	clearSave,
	type KeyValueStorage,
	LEGACY_SAVE_KEY_V1,
	LEGACY_SAVE_KEY_V2,
	loadAiSpeed,
	loadMuted,
	loadSave,
	MUTE_KEY,
	migrateSaveV1toV3,
	migrateSaveV2toV3,
	parseSave,
	persistAiSpeed,
	persistMuted,
	persistSave,
	SAVE_KEY,
	SAVE_VERSION,
	type SaveEnvelope,
	validateSave,
} from "./persistence";

/** In-memory KeyValueStorage fake. */
function fakeStorage(initial: Record<string, string> = {}): KeyValueStorage & {
	dump(): Record<string, string>;
} {
	const map = new Map(Object.entries(initial));
	return {
		dump: () => Object.fromEntries(map),
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => {
			map.set(key, value);
		},
		removeItem: (key) => {
			map.delete(key);
		},
	};
}

function sampleGame(): GameState {
	return createGame(2);
}

function sampleEnvelope(game: GameState = sampleGame()): SaveEnvelope {
	return {
		v: SAVE_VERSION,
		savedAt: 1_700_000_000_000,
		game,
		phase: "awaitingRoll",
		resumePhase: "awaitingEndTurn",
		pendingDecision: null,
		pendingCard: null,
		pendingTrade: null,
		message: "Nova, you're up.",
	};
}

describe("save round-trip", () => {
	it("persists and restores an envelope verbatim", () => {
		const storage = fakeStorage();
		const envelope = sampleEnvelope();
		expect(persistSave(envelope, storage)).toBe(true);
		expect(loadSave(storage)).toEqual(envelope);
	});

	it("restores a mid-decision envelope (pending decision + card)", () => {
		const storage = fakeStorage();
		const envelope: SaveEnvelope = {
			...sampleEnvelope(),
			phase: "resolving",
			pendingDecision: { kind: "buy", index: 1, price: 60 },
			pendingCard: { deck: "cosmicAnomaly", cardId: "eclipse", playerId: 0 },
		};
		persistSave(envelope, storage);
		expect(loadSave(storage)).toEqual(envelope);
	});

	it("serializes to the versioned key", () => {
		const storage = fakeStorage();
		persistSave(sampleEnvelope(), storage);
		expect(storage.dump()[SAVE_KEY]).toContain(`"v":${SAVE_VERSION}`);
	});
});

describe("corrupt and incompatible saves decay silently", () => {
	it("rejects malformed JSON", () => {
		expect(parseSave("{not json")).toBeNull();
		expect(loadSave(fakeStorage({ [SAVE_KEY]: "{not json" }))).toBeNull();
	});

	it("rejects a missing save", () => {
		expect(parseSave(null)).toBeNull();
		expect(loadSave(fakeStorage())).toBeNull();
	});

	it("rejects a version mismatch", () => {
		const stale = JSON.stringify({ ...sampleEnvelope(), v: SAVE_VERSION + 1 });
		expect(loadSave(fakeStorage({ [SAVE_KEY]: stale }))).toBeNull();
	});

	it("rejects structurally invalid games", () => {
		const broken = [
			{ ...sampleEnvelope(), game: { ...sampleGame(), players: [] } },
			{ ...sampleEnvelope(), game: { ...sampleGame(), currentPlayerIndex: 9 } },
			{
				...sampleEnvelope(),
				game: { ...sampleGame(), owners: { 99: 0 } }, // out-of-range ring index
			},
			{
				...sampleEnvelope(),
				game: {
					...sampleGame(),
					decks: {
						cosmicAnomaly: { drawPile: ["notACard"], discardPile: [] },
						subspaceTransmission: { drawPile: [], discardPile: [] },
					},
				},
			},
			{ ...sampleEnvelope(), pendingDecision: { kind: "wizard", index: 1 } },
			{ ...sampleEnvelope(), phase: "notAPhase" },
			// M7 slots decay like any other corruption:
			{ ...sampleEnvelope(), game: { ...sampleGame(), auction: { index: 99 } } },
			{
				...sampleEnvelope(),
				game: {
					...sampleGame(),
					auction: {
						index: 1,
						listPrice: 60,
						startBid: 10,
						currentBid: 0,
						activeBidders: [0, 9], // seat 9 does not exist
						turnPlayerId: 0,
					},
				},
			},
			{ ...sampleEnvelope(), pendingTrade: { fromId: 0, toId: 0 } }, // self-trade
			{
				...sampleEnvelope(),
				pendingTrade: {
					fromId: 0,
					toId: 1,
					from: { credits: -5, planetIndexes: [], galaxyIndexes: [], thrusters: 0 },
					to: { credits: 0, planetIndexes: [], galaxyIndexes: [], thrusters: 0 },
					proposedTurn: 0,
				},
			},
		];
		for (const envelope of broken) {
			expect(validateSave(envelope)).toBeNull();
			expect(parseSave(JSON.stringify(envelope))).toBeNull();
		}
	});

	it("survives a storage that throws on every access", () => {
		const hostile: KeyValueStorage = {
			getItem: () => {
				throw new Error("denied");
			},
			setItem: () => {
				throw new Error("quota");
			},
			removeItem: () => {
				throw new Error("denied");
			},
		};
		expect(persistSave(sampleEnvelope(), hostile)).toBe(false);
		expect(loadSave(hostile)).toBeNull();
		expect(() => clearSave(hostile)).not.toThrow();
		expect(loadMuted(hostile)).toBe(false);
		expect(() => persistMuted(true, hostile)).not.toThrow();
	});

	it("degrades to no-ops without any storage", () => {
		expect(persistSave(sampleEnvelope(), null)).toBe(false);
		expect(loadSave(null)).toBeNull();
		expect(() => clearSave(null)).not.toThrow();
		expect(loadMuted(null)).toBe(false);
	});
});

describe("mute preference independence", () => {
	it("round-trips and survives a match-save clear", () => {
		const storage = fakeStorage();
		persistMuted(true, storage);
		expect(loadMuted(storage)).toBe(true);
		persistSave(sampleEnvelope(), storage);
		clearSave(storage);
		expect(loadSave(storage)).toBeNull();
		expect(loadMuted(storage)).toBe(true);
		expect(storage.dump()[SAVE_KEY]).toBeUndefined();
	});

	it("defaults to sound-on and toggles back", () => {
		const storage = fakeStorage();
		expect(loadMuted(storage)).toBe(false);
		persistMuted(true, storage);
		persistMuted(false, storage);
		expect(loadMuted(storage)).toBe(false);
	});
});

/**
 * A concrete legacy v1 save (M4/M5 shape): mid-match, two pilots, an open
 * buy decision, a log, and NO seat controller/aiProfile fields. Built by
 * stripping the v2 metadata off a live envelope so the fixture can never
 * drift from the real schema.
 */
function legacyV1Fixture(): Record<string, unknown> {
	const { auction: _auction, ...game } = sampleGame();
	const enriched = {
		...game,
		owners: { 1: 0, 2: 1 },
		log: [
			{ id: 0, turn: 1, playerId: 0, text: "Nova bought Mercury for 60₡." },
			{ id: 1, turn: 1, playerId: 1, text: "Orion bought Venus for 100₡." },
		],
		players: game.players.map((player, index) => ({
			...player,
			credits: index === 0 ? 1240 : 1500,
			position: index === 0 ? 6 : 0,
		})),
	};
	const envelope: Record<string, unknown> = {
		v: 1,
		savedAt: 1_699_000_000_000,
		game: enriched,
		phase: "resolving",
		resumePhase: "awaitingEndTurn",
		pendingDecision: { kind: "buy", index: 6, price: 180 },
		pendingCard: null,
		message: "Phobos is unclaimed — claim it for 180₡?",
	};
	return envelope;
}

/**
 * A concrete legacy v2 save (M6 shape): seat controller/aiProfile metadata
 * present, but no game.auction and no envelope pendingTrade — the fields v3
 * introduced. Built by stripping the v3 slots off a live envelope.
 */
function legacyV2Fixture(): Record<string, unknown> {
	const { auction: _auction, ...game } = sampleGame();
	const players = game.players.map((player, index) => ({
		...player,
		controller: index === 0 ? "ai" : "human",
		aiProfile: index === 0 ? "aggressive" : "conservative",
	}));
	return {
		v: 2,
		savedAt: 1_699_500_000_000,
		game: { ...game, players, owners: { 1: 0, 2: 1 } },
		phase: "awaitingEndTurn",
		resumePhase: "awaitingEndTurn",
		pendingDecision: null,
		pendingCard: null,
		message: "Orion, you're up.",
	};
}

describe("v1 → v3 schema migration (M7)", () => {
	it("migrates a legacy v1 envelope losslessly — seats default to Human", () => {
		const migrated = migrateSaveV1toV3(legacyV1Fixture());
		expect(migrated).not.toBeNull();
		const envelope = migrated as SaveEnvelope;
		expect(envelope.v).toBe(SAVE_VERSION);
		// savedAt survives verbatim — "saved … ago" stays honest.
		expect(envelope.savedAt).toBe(1_699_000_000_000);
		// Every seat defaults to Human/Conservative without discarding progress.
		for (const player of envelope.game.players) {
			expect(player.controller).toBe("human");
			expect(player.aiProfile).toBe("conservative");
		}
		// Progress is intact: credits, positions, owners, log, open decision.
		expect(envelope.game.players[0].credits).toBe(1240);
		expect(envelope.game.players[0].position).toBe(6);
		expect(envelope.game.owners).toEqual({ 1: 0, 2: 1 });
		expect(envelope.game.log).toHaveLength(2);
		expect(envelope.pendingDecision).toEqual({ kind: "buy", index: 6, price: 180 });
		expect(envelope.phase).toBe("resolving");
		expect(envelope.resumePhase).toBe("awaitingEndTurn");
		expect(envelope.message).toContain("Phobos");
		// The M7 slots arrive empty — a v1 save never had an auction or offer.
		expect(envelope.game.auction).toBeNull();
		expect(envelope.pendingTrade).toBeNull();
		// The migrated output provably passes the strict v3 validator.
		expect(validateSave(envelope)).toEqual(envelope);
	});

	it("the migrated envelope round-trips through storage verbatim", () => {
		const storage = fakeStorage();
		const migrated = migrateSaveV1toV3(legacyV1Fixture());
		expect(migrated).not.toBeNull();
		persistSave(migrated as SaveEnvelope, storage);
		expect(loadSave(storage)).toEqual(migrated);
	});

	it("the committed v1 fixture migrates losslessly (byte-faithful M4/M5 shape)", () => {
		const migrated = migrateSaveV1toV3(legacyV1SaveFixture);
		expect(migrated).not.toBeNull();
		const envelope = migrated as SaveEnvelope;
		expect(envelope.v).toBe(SAVE_VERSION);
		expect(envelope.savedAt).toBe(1_699_000_000_000);
		expect(envelope.game.players[0].credits).toBe(1240);
		expect(envelope.game.players[0].position).toBe(6);
		expect(envelope.game.owners).toEqual({ 1: 0, 2: 1 });
		expect(envelope.pendingDecision).toEqual({ kind: "buy", index: 6, price: 180 });
		expect(envelope.phase).toBe("resolving");
		expect(envelope.message).toContain("Phobos");
		for (const player of envelope.game.players) {
			expect(player.controller).toBe("human");
			expect(player.aiProfile).toBe("conservative");
		}
		expect(validateSave(envelope)).toEqual(envelope);
	});

	it("rejects corrupt, truncated, or foreign-version legacy payloads", () => {
		expect(migrateSaveV1toV3(null)).toBeNull();
		expect(migrateSaveV1toV3("{not json")).toBeNull();
		expect(migrateSaveV1toV3({ ...legacyV1Fixture(), v: 2 })).toBeNull();
		expect(migrateSaveV1toV3({ ...legacyV1Fixture(), v: 99 })).toBeNull();
		expect(migrateSaveV1toV3({ ...legacyV1Fixture(), game: { players: [] } })).toBeNull();
		expect(migrateSaveV1toV3({ ...legacyV1Fixture(), savedAt: "yesterday" })).toBeNull();
	});

	it("a v1 save with AI metadata already present still migrates (defaults win)", () => {
		// Legacy saves never carried these fields, but a hand-edited one must
		// not crash boot — migration overwrites them with the Human defaults.
		const fixture = legacyV1Fixture();
		const game = fixture.game as { players: Record<string, unknown>[] };
		game.players[0].controller = "ai";
		game.players[0].aiProfile = "aggressive";
		const migrated = migrateSaveV1toV3(fixture);
		expect(migrated).not.toBeNull();
		expect((migrated as SaveEnvelope).game.players[0].controller).toBe("human");
	});
});

describe("v2 → v3 schema migration (M7)", () => {
	it("migrates a v2 envelope losslessly — seat metadata and progress survive", () => {
		const migrated = migrateSaveV2toV3(legacyV2Fixture());
		expect(migrated).not.toBeNull();
		const envelope = migrated as SaveEnvelope;
		expect(envelope.v).toBe(SAVE_VERSION);
		expect(envelope.savedAt).toBe(1_699_500_000_000);
		// Seat metadata is NOT reset — the M6 whole point was persistence.
		expect(envelope.game.players[0].controller).toBe("ai");
		expect(envelope.game.players[0].aiProfile).toBe("aggressive");
		expect(envelope.game.players[1].controller).toBe("human");
		expect(envelope.game.owners).toEqual({ 1: 0, 2: 1 });
		expect(envelope.message).toContain("Orion");
		// The M7 slots arrive empty — a v2 save never had an auction or offer.
		expect(envelope.game.auction).toBeNull();
		expect(envelope.pendingTrade).toBeNull();
		expect(validateSave(envelope)).toEqual(envelope);
	});

	it("the committed v2 fixture migrates losslessly (byte-faithful M6 shape)", () => {
		const migrated = migrateSaveV2toV3(legacyV2SaveFixture);
		expect(migrated).not.toBeNull();
		const envelope = migrated as SaveEnvelope;
		expect(envelope.v).toBe(SAVE_VERSION);
		expect(envelope.savedAt).toBe(1_699_000_000_000);
		expect(envelope.game.players[0].controller).toBe("ai");
		expect(envelope.game.players[0].aiProfile).toBe("aggressive");
		expect(envelope.game.players[0].credits).toBe(1240);
		expect(envelope.pendingDecision).toEqual({ kind: "buy", index: 6, price: 180 });
		expect(validateSave(envelope)).toEqual(envelope);
	});

	it("rejects corrupt, truncated, or foreign-version v2 payloads", () => {
		expect(migrateSaveV2toV3(null)).toBeNull();
		expect(migrateSaveV2toV3("{not json")).toBeNull();
		expect(migrateSaveV2toV3({ ...legacyV2Fixture(), v: 1 })).toBeNull();
		expect(migrateSaveV2toV3({ ...legacyV2Fixture(), v: 99 })).toBeNull();
		expect(migrateSaveV2toV3({ ...legacyV2Fixture(), game: { players: [] } })).toBeNull();
		expect(migrateSaveV2toV3({ ...legacyV2Fixture(), savedAt: "yesterday" })).toBeNull();
	});
});

describe("loadSave preference & normalization (M7)", () => {
	it("prefers the v3 key when legacy keys coexist", () => {
		const storage = fakeStorage();
		const current = sampleEnvelope();
		persistSave(current, storage);
		storage.setItem(LEGACY_SAVE_KEY_V2, JSON.stringify(legacyV2Fixture()));
		storage.setItem(LEGACY_SAVE_KEY_V1, JSON.stringify(legacyV1Fixture()));
		expect(loadSave(storage)).toEqual(current);
		// The legacy copies are untouched until the v3 key goes away.
		expect(storage.getItem(LEGACY_SAVE_KEY_V2)).not.toBeNull();
	});

	it("migrates a v2-only save and normalizes storage in place", () => {
		const storage = fakeStorage();
		storage.setItem(LEGACY_SAVE_KEY_V2, JSON.stringify(legacyV2Fixture()));
		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.v).toBe(SAVE_VERSION);
		// Normalized: the v3 key now holds the save, both legacy keys are gone.
		expect(storage.getItem(LEGACY_SAVE_KEY_V2)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
		expect(parseSave(storage.getItem(SAVE_KEY))).toEqual(loaded);
		// A second load reads the v3 key directly — migration ran exactly once.
		expect(loadSave(storage)).toEqual(loaded);
	});

	it("migrates a v1-only save and normalizes storage in place", () => {
		const storage = fakeStorage();
		storage.setItem(LEGACY_SAVE_KEY_V1, JSON.stringify(legacyV1Fixture()));
		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.v).toBe(SAVE_VERSION);
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
		expect(parseSave(storage.getItem(SAVE_KEY))).toEqual(loaded);
	});

	it("a corrupt v2 payload falls through to a valid v1 save", () => {
		const storage = fakeStorage();
		storage.setItem(LEGACY_SAVE_KEY_V2, "{truncated mid-match");
		storage.setItem(LEGACY_SAVE_KEY_V1, JSON.stringify(legacyV1Fixture()));
		const loaded = loadSave(storage);
		expect(loaded).not.toBeNull();
		expect(loaded?.v).toBe(SAVE_VERSION);
		expect(storage.getItem(LEGACY_SAVE_KEY_V2)).toBeNull();
	});

	it("discarding a migrated match never resurrects from stale legacy keys", () => {
		const storage = fakeStorage();
		storage.setItem(LEGACY_SAVE_KEY_V2, JSON.stringify(legacyV2Fixture()));
		storage.setItem(LEGACY_SAVE_KEY_V1, JSON.stringify(legacyV1Fixture()));
		expect(loadSave(storage)).not.toBeNull();
		clearSave(storage);
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY_V2)).toBeNull();
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
		expect(storage.getItem(SAVE_KEY)).toBeNull();
	});

	it("clearSave removes every match key even when only legacy ones exist", () => {
		const storage = fakeStorage();
		storage.setItem(LEGACY_SAVE_KEY_V1, JSON.stringify(legacyV1Fixture()));
		clearSave(storage);
		expect(storage.getItem(LEGACY_SAVE_KEY_V1)).toBeNull();
		expect(loadSave(storage)).toBeNull();
	});

	it("the v3 validator enum-checks seats, auctions, and trade offers", () => {
		const migrated = migrateSaveV2toV3(legacyV2Fixture());
		expect(migrated).not.toBeNull();
		const tampered = JSON.parse(JSON.stringify(migrated)) as {
			game: {
				players: { controller: string; aiProfile: string }[];
				auction: Record<string, unknown> | null;
			};
			pendingTrade: Record<string, unknown> | null;
		};
		tampered.game.players[0].controller = "robot";
		expect(validateSave(tampered)).toBeNull();
		tampered.game.players[0].controller = "ai";
		tampered.game.players[0].aiProfile = "suicidal";
		expect(validateSave(tampered)).toBeNull();
		tampered.game.players[0].aiProfile = "aggressive";
		expect(validateSave(tampered)).not.toBeNull();
		// A malformed auction slot decays the whole save.
		tampered.game.auction = { index: 1 };
		expect(validateSave(tampered)).toBeNull();
		tampered.game.auction = null;
		expect(validateSave(tampered)).not.toBeNull();
		// A self-trade offer is rejected; clearing it is not.
		tampered.pendingTrade = {
			fromId: 0,
			toId: 0,
			from: { credits: 0, planetIndexes: [], galaxyIndexes: [], thrusters: 0 },
			to: { credits: 0, planetIndexes: [], galaxyIndexes: [], thrusters: 0 },
			proposedTurn: 0,
		};
		expect(validateSave(tampered)).toBeNull();
		tampered.pendingTrade = null;
		expect(validateSave(tampered)).not.toBeNull();
	});
});

describe("AI Speed preference independence (M6)", () => {
	it("defaults to normal and round-trips", () => {
		const storage = fakeStorage();
		expect(loadAiSpeed(storage)).toBe("normal");
		persistAiSpeed("fast", storage);
		expect(loadAiSpeed(storage)).toBe("fast");
		expect(storage.getItem(AI_SPEED_KEY)).toBe("fast");
	});

	it("decays corrupt values to normal", () => {
		const storage = fakeStorage({ [AI_SPEED_KEY]: "warp-9" });
		expect(loadAiSpeed(storage)).toBe("normal");
	});

	it("survives a match-save clear and never bumps the envelope", () => {
		const storage = fakeStorage();
		persistAiSpeed("fast", storage);
		persistSave(sampleEnvelope(), storage);
		clearSave(storage);
		expect(loadSave(storage)).toBeNull();
		expect(loadAiSpeed(storage)).toBe("fast");
		expect(parseSave(storage.getItem(SAVE_KEY))).toBeNull();
	});

	it("degrades to no-ops without storage", () => {
		expect(loadAiSpeed(null)).toBe("normal");
		expect(() => persistAiSpeed("fast", null)).not.toThrow();
	});
});

/**
 * M8 hardening: the full localStorage recovery matrix. Every payload class the
 * wild can produce — a valid v3 save, legacy v1/v2 saves, a FUTURE-version save
 * (written by a newer app), a TRUNCATED write (quota crash / partial flush), and
 * plain CORRUPTION — must either migrate losslessly or decay silently to a fresh
 * state. The invariant that matters most: recovery never throws, so a bad save
 * can never brick boot.
 */
describe("M8 save recovery matrix", () => {
	/** A valid v3 envelope, plus the serialized form the storage layer sees. */
	function v3(): { envelope: SaveEnvelope; json: string } {
		const envelope = sampleEnvelope();
		return { envelope, json: JSON.stringify(envelope) };
	}

	it("recovers a valid v3 save verbatim (round-trip baseline)", () => {
		const { envelope, json } = v3();
		expect(loadSave(fakeStorage({ [SAVE_KEY]: json }))).toEqual(envelope);
	});

	it("migrates committed v1 and v2 fixtures losslessly", () => {
		expect(migrateSaveV1toV3(legacyV1SaveFixture)).not.toBeNull();
		expect(migrateSaveV2toV3(legacyV2SaveFixture)).not.toBeNull();
		// And through the storage layer, normalized under the v3 key.
		const v1 = loadSave(fakeStorage({ [LEGACY_SAVE_KEY_V1]: JSON.stringify(legacyV1SaveFixture) }));
		expect(v1).not.toBeNull();
		expect(v1?.v).toBe(SAVE_VERSION);
	});

	it("rejects a future-version save — an older app never loads a newer schema", () => {
		// A v3-shaped envelope stamped with a future version must decay, NOT
		// migrate (migration only walks BACKWARD, v1/v2 → v3, never forward).
		for (const future of [SAVE_VERSION + 1, 4, 99, 1_000]) {
			const payload = JSON.stringify({ ...sampleEnvelope(), v: future });
			expect(validateSave(JSON.parse(payload)), `v=${future}`).toBeNull();
			expect(parseSave(payload), `v=${future}`).toBeNull();
			expect(loadSave(fakeStorage({ [SAVE_KEY]: payload })), `v=${future}`).toBeNull();
		}
	});

	it("a future-version save never clobbers a valid save or the preferences", () => {
		const storage = fakeStorage({
			[SAVE_KEY]: JSON.stringify({ ...sampleEnvelope(), v: 99 }),
			[MUTE_KEY]: "true",
		});
		// The future save under the v3 key is ignored; the mute preference lives.
		expect(loadSave(storage)).toBeNull();
		expect(loadMuted(storage)).toBe(true);
	});

	it("recovers truncated writes — partial JSON, empty, and degenerate payloads", () => {
		const { json } = v3();
		// Cut the serialized envelope at several points: mid-token (invalid JSON)
		// and near-complete (valid JSON, missing tail fields) both must decay.
		const truncations = [
			json.slice(0, Math.floor(json.length * 0.25)),
			json.slice(0, Math.floor(json.length * 0.6)),
			json.slice(0, json.length - 1),
			json.slice(0, json.length - 8),
			"",
			"   ",
			"null",
			"[]",
			"{}",
			'"a string"',
			"123",
			"{not json at all",
		];
		for (const raw of truncations) {
			expect(() => parseSave(raw), `parse ${JSON.stringify(raw.slice(0, 24))}`).not.toThrow();
			expect(parseSave(raw), `parse ${JSON.stringify(raw.slice(0, 24))}`).toBeNull();
			expect(loadSave(fakeStorage({ [SAVE_KEY]: raw }))).toBeNull();
		}
	});

	it("recovers structural corruption — wrong types and out-of-range fields", () => {
		const corrupted: unknown[] = [
			{ ...sampleEnvelope(), game: null },
			{ ...sampleEnvelope(), game: [] },
			{ ...sampleEnvelope(), game: { ...sampleGame(), players: "not-an-array" } },
			{ ...sampleEnvelope(), savedAt: "yesterday" },
			{ ...sampleEnvelope(), phase: 42 },
			{ ...sampleEnvelope(), pendingDecision: { kind: "wizard" } },
			{ ...sampleEnvelope(), game: { ...sampleGame(), currentPlayerIndex: 99 } },
			{ ...sampleEnvelope(), game: { ...sampleGame(), owners: { 999: 0 } } },
			{ ...sampleEnvelope(), game: { ...sampleGame(), auction: { index: 1 } } },
		];
		for (const payload of corrupted) {
			const raw = JSON.stringify(payload);
			expect(() => parseSave(raw)).not.toThrow();
			expect(parseSave(raw)).toBeNull();
		}
	});

	it("the whole matrix migrates-or-recovers and never throws", () => {
		const { json } = v3();
		const payloads: { label: string; raw: string | null }[] = [
			{ label: "v3-valid", raw: json },
			{ label: "v1-fixture", raw: JSON.stringify(legacyV1SaveFixture) },
			{ label: "v2-fixture", raw: JSON.stringify(legacyV2SaveFixture) },
			{ label: "future-v", raw: JSON.stringify({ ...sampleEnvelope(), v: 99 }) },
			{ label: "truncated", raw: json.slice(0, json.length - 12) },
			{ label: "corrupt", raw: "{oops" },
			{ label: "empty", raw: "" },
			{ label: "missing", raw: null },
		];
		for (const { label, raw } of payloads) {
			const storage = fakeStorage(raw === null ? {} : { [SAVE_KEY]: raw });
			// Capture "did it throw" AND the resolved value from a single call — the
			// assignment stays in TS's control-flow graph (a callback assignment would
			// narrow `value` to `never`) and the two observations stay consistent.
			let threw: string | null = null;
			let value: SaveEnvelope | null = null;
			try {
				value = loadSave(storage);
			} catch (err) {
				threw = err instanceof Error ? err.message : String(err);
			}
			expect(threw, `load ${label} threw: ${threw ?? ""}`).toBeNull();
			// Every class either resolves to a VALID v3 envelope or to null —
			// never a half-parse, never an exception, never a crash at boot.
			if (value !== null) {
				expect(value.v, `${label} resolved to a non-v3 envelope`).toBe(SAVE_VERSION);
				expect(validateSave(value), `${label} resolved to an invalid envelope`).not.toBeNull();
			}
		}
	});
});
