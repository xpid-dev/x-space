import { describe, expect, it } from "vitest";
import { LEGACY_V1_SAVE } from "../../../tests/fixtures/legacyV1Save";
import { LEGACY_V2_SAVE } from "../../../tests/fixtures/legacyV2Save";
import { baseState, memoryStorage, phaseState } from "../../../tests/fixtures/persistenceFixtures";
import {
	clearSave,
	createSavePayload,
	loadSave,
	parseSave,
	SAVE_KEY,
	SAVE_SCHEMA_VERSION,
	serializeSave,
	writeSave,
} from "./persistence";
import { restoreSession } from "./restore";
import {
	AI_SAVE_SCHEMA_VERSION,
	LEGACY_SAVE_SCHEMA_VERSION,
	migrateV1ToV2,
	migrateV2ToV3,
} from "./saveMigration";

const LEGACY_V1_RAW = JSON.stringify(LEGACY_V1_SAVE);
const LEGACY_V2_RAW = JSON.stringify(LEGACY_V2_SAVE);

function concreteV3Raw(phase: "standard" | "auction" | "trade" = "standard"): string {
	const state =
		phase === "standard"
			? baseState()
			: phaseState(phase === "auction" ? "auction" : "trade-review");
	return serializeSave(
		createSavePayload(
			state,
			{
				count: 2,
				players: state.players.map((player) => ({
					name: player.name,
					color: player.color,
					icon: player.icon,
					controller: player.controller,
					aiProfile: player.aiProfile,
				})),
				modifiers: state.modifiers,
			},
			[{ id: 1, text: `fixture ${phase}`, tone: "info" }],
			1735689600000,
		),
	);
}

describe("save recovery matrix", () => {
	it("rejects corrupt, truncated, empty, non-object, and future saves without throwing", () => {
		const future = JSON.stringify({
			...createSavePayload(baseState(), null, [], 10),
			schemaVersion: SAVE_SCHEMA_VERSION + 1,
		});
		const invalidRaws = [
			"",
			"{",
			"{not-json",
			"null",
			"[]",
			"42",
			'"text"',
			"{}",
			JSON.stringify({ schemaVersion: 0 }),
			JSON.stringify({ schemaVersion: SAVE_SCHEMA_VERSION, savedAt: 1, log: [] }),
			JSON.stringify({ ...createSavePayload(baseState(), null, [], 1), state: null }),
			JSON.stringify({ ...createSavePayload(baseState(), null, [], 1), state: [] }),
			JSON.stringify({ ...createSavePayload(baseState(), null, [], 1), schemaVersion: "3" }),
			JSON.stringify({ ...createSavePayload(baseState(), null, [], 1), savedAt: "now" }),
			LEGACY_V1_RAW.slice(0, 120),
			LEGACY_V2_RAW.slice(0, 120),
			future,
		];
		for (const raw of invalidRaws) {
			expect(() => parseSave(raw), raw.slice(0, 32)).not.toThrow();
			expect(parseSave(raw), raw.slice(0, 32)).toBeNull();

			const storage = memoryStorage({
				[SAVE_KEY]: raw,
				"unrelated:key": "preserve-me",
			});
			expect(loadSave(storage), `load ${raw.slice(0, 32)}`).toBeNull();
			expect(storage.getItem(SAVE_KEY)).toBeNull();
			expect(storage.getItem("unrelated:key")).toBe("preserve-me");
			expect(loadSave(storage)).toBeNull();
		}
	});

	it("loads concrete v3 fixtures for standard, auction, and trade-review states", () => {
		for (const phase of ["standard", "auction", "trade"] as const) {
			const parsed = parseSave(concreteV3Raw(phase));
			expect(parsed, phase).not.toBeNull();
			if (!parsed) continue;
			expect(parsed.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
			expect(parsed.schemaVersion).toBe(3);
			expect(restoreSession(parsed).state).toEqual(parsed.state);
			if (phase === "auction") expect(parsed.state.pendingAuction).not.toBeNull();
			if (phase === "trade") expect(parsed.state.pendingTrade).not.toBeNull();

			const storage = memoryStorage({
				[SAVE_KEY]: concreteV3Raw(phase),
				"unrelated:key": "keep",
			});
			const loaded = loadSave(storage);
			expect(loaded, phase).toEqual(parsed);
			expect(storage.getItem("unrelated:key")).toBe("keep");
		}
	});

	it("loads and losslessly migrates legacy v1 and v2 fixtures from storage", () => {
		const rawV1 = JSON.parse(LEGACY_V1_RAW) as Record<string, unknown>;
		const rawV2 = JSON.parse(LEGACY_V2_RAW) as Record<string, unknown>;
		const storage = memoryStorage({
			[SAVE_KEY]: LEGACY_V1_RAW,
			"unrelated:key": "keep",
		});
		const v1 = loadSave(storage);
		expect(v1).not.toBeNull();
		if (v1) {
			expect(v1.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
			expect(v1.state.pendingAuction).toBeNull();
			expect(v1.state.pendingTrade).toBeNull();
			expect(v1.state.players.every((player) => player.controller === "human")).toBe(true);
			expect(restoreSession(v1).state).toEqual(v1.state);
		}
		expect(rawV1.schemaVersion).toBe(LEGACY_SAVE_SCHEMA_VERSION);
		expect(storage.getItem("unrelated:key")).toBe("keep");

		storage.setItem(SAVE_KEY, LEGACY_V2_RAW);
		const v2 = loadSave(storage);
		expect(v2).not.toBeNull();
		if (v2) {
			expect(v2.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
			expect(v2.state.pendingAuction).toBeNull();
			expect(v2.state.pendingTrade).toBeNull();
			expect(v2.state.players[1]).toMatchObject({
				controller: "ai",
				aiProfile: "aggressive",
			});
			expect(restoreSession(v2).state).toEqual(v2.state);
		}
		expect(rawV2.schemaVersion).toBe(AI_SAVE_SCHEMA_VERSION);
		expect(RAW_V2_PENDING_CHECK(rawV2)).toBe(true);
	});

	it("migration helpers stay non-throwing and idempotent on unexpected input", () => {
		for (const input of [null, undefined, 1, "x", [], {}, { schemaVersion: 99 }]) {
			expect(() => migrateV1ToV2(input)).not.toThrow();
			expect(() => migrateV2ToV3(input)).not.toThrow();
		}
		expect(migrateV1ToV2({ schemaVersion: 1, state: { players: [{}] } })).toMatchObject({
			schemaVersion: 2,
			state: { players: [{ controller: "human", aiProfile: null }] },
		});
		const v3 = { schemaVersion: 3, state: { pendingAuction: null, pendingTrade: null } };
		expect(migrateV2ToV3(v3)).toBe(v3);
		expect(migrateV2ToV3(migrateV2ToV3({ schemaVersion: 2, state: {} }))).toEqual({
			schemaVersion: 3,
			state: { pendingAuction: null, pendingTrade: null },
		});
	});

	it("keeps storage failures silent and leaves keys untouched when reads throw", () => {
		let reads = 0;
		let writes = 0;
		let removes = 0;
		const failing = {
			getItem: () => {
				reads += 1;
				throw new Error("blocked");
			},
			setItem: () => {
				writes += 1;
				throw new Error("quota");
			},
			removeItem: () => {
				removes += 1;
				throw new Error("blocked");
			},
		};
		expect(loadSave(failing)).toBeNull();
		expect(reads).toBe(1);
		expect(removes).toBe(0);
		expect(writeSave(createSavePayload(baseState(), null, [], 1), failing)).toBe(false);
		expect(writes).toBe(1);
		expect(() => clearSave(failing)).not.toThrow();
		expect(removes).toBe(1);
		expect(loadSave(null)).toBeNull();
		expect(writeSave(createSavePayload(baseState(), null, [], 1), null)).toBe(false);
		expect(() => clearSave(null)).not.toThrow();

		const storage = memoryStorage({ "unrelated:key": "keep" });
		expect(loadSave(storage)).toBeNull();
		expect(storage.getItem("unrelated:key")).toBe("keep");
	});
});

function RAW_V2_PENDING_CHECK(raw: Record<string, unknown>): boolean {
	const state = raw.state as Record<string, unknown>;
	return !("pendingAuction" in state) && !("pendingTrade" in state);
}
