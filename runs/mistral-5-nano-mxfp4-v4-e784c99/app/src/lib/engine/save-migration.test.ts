import { describe, expect, it } from "vitest";
import v1Fixture from "./fixtures/v1-save.json";
import v2Fixture from "./fixtures/v2-save.json";
import { createGame, defaultPlayerSetup } from "./game";
import { parseSaveWithMigration, SAVE_SCHEMA_VERSION, serializeSave } from "./save";
import type { GameState } from "./types";

function legacyEnvelope(state: GameState): Record<string, unknown> {
	const players = state.players.map((player) => {
		const legacy: Record<string, unknown> = { ...player };
		delete legacy.controller;
		return legacy;
	});
	return { schemaVersion: 1, state: { ...state, players } };
}

describe("save schema v1/v2 to v3 migration", () => {
	it("migrates concrete v1 and v2 envelopes losslessly and rewrites v3", () => {
		const fromV1 = parseSaveWithMigration(v1Fixture);
		expect(fromV1.migrated).toBe(true);
		expect(fromV1.state).toEqual({
			...v1Fixture.state,
			players: v1Fixture.state.players.map((player) => ({
				...player,
				controller: { type: "human" },
			})),
		});
		const fromV2 = parseSaveWithMigration(v2Fixture);
		expect(fromV2.migrated).toBe(true);
		expect(fromV2.state).toEqual(v2Fixture.state);
		expect(fromV2.state.players[0]?.controller).toEqual({ type: "ai", profile: "aggressive" });
		for (const migrated of [fromV1, fromV2]) {
			const envelope = JSON.parse(serializeSave(migrated.state)) as Record<string, unknown>;
			expect(envelope.schemaVersion).toBe(3);
			expect(parseSaveWithMigration(envelope)).toEqual({ state: migrated.state, migrated: false });
		}
	});

	it("adds only Human controllers and preserves every legacy field", () => {
		const state = createGame(4, undefined, () => 0.5);
		const legacy = legacyEnvelope(state);
		const result = parseSaveWithMigration(legacy);
		expect(result.migrated).toBe(true);
		expect(result.state).toEqual(state);
		expect(result.state.players.every((player) => player.controller.type === "human")).toBe(true);
		const envelope = JSON.parse(serializeSave(result.state)) as Record<string, unknown>;
		expect(envelope.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
	});

	it("round-trips AI controllers without dropping profile metadata", () => {
		const state = createGame(
			2,
			{
				players: [
					{ ...defaultPlayerSetup(0), controller: { type: "ai", profile: "aggressive" } },
					defaultPlayerSetup(1),
				],
				modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
			},
			() => 0.5,
		);
		const parsed = parseSaveWithMigration(JSON.parse(serializeSave(state)) as unknown);
		expect(parsed.migrated).toBe(false);
		expect(parsed.state).toEqual(state);
		expect(parsed.state.players[0]?.controller).toEqual({ type: "ai", profile: "aggressive" });
	});

	it("rejects incomplete v1 data instead of applying fixture defaults", () => {
		const state = createGame(2, undefined, () => 0.5);
		const legacy = legacyEnvelope(state);
		const legacyState = legacy.state as Record<string, unknown>;
		delete legacyState.round;
		expect(() => parseSaveWithMigration(legacy)).toThrow("round");
		const missingThrusters = legacyEnvelope(state);
		const players = missingThrusters.state as { players: Record<string, unknown>[] };
		delete players.players[0]?.escapeThrusters;
		expect(() => parseSaveWithMigration(missingThrusters)).toThrow("player");
	});

	it("rejects malformed v2 controllers and future envelopes", () => {
		const state = createGame(2, undefined, () => 0.5);
		const envelope = JSON.parse(serializeSave(state)) as Record<string, unknown>;
		const stateRecord = envelope.state as Record<string, unknown>;
		const players = stateRecord.players as Record<string, unknown>[];
		players[0] = { ...players[0], controller: { type: "ai", profile: "unknown" } };
		expect(() => parseSaveWithMigration(envelope)).toThrow("player");
		expect(() => parseSaveWithMigration({ ...envelope, schemaVersion: 99 })).toThrow("schema");
	});
});
