import { validateGameState } from "./save-validation";
import type { GameState } from "./types";
import { record } from "./validation";

export const SAVE_SCHEMA_VERSION = 3;
export const LEGACY_SAVE_SCHEMA_VERSION = 1;
export const PREVIOUS_SAVE_SCHEMA_VERSION = 2;

export interface SaveEnvelope {
	schemaVersion: typeof SAVE_SCHEMA_VERSION;
	state: GameState;
}

export type { SaveValidationOptions } from "./save-validation";
export { validateGameState };

export interface ParsedSave {
	state: GameState;
	migrated: boolean;
}

export function serializeSave(state: GameState): string {
	const envelope: SaveEnvelope = { schemaVersion: SAVE_SCHEMA_VERSION, state };
	return JSON.stringify(envelope);
}

export function parseSaveWithMigration(value: unknown): ParsedSave {
	const envelope = record(value);
	if (!envelope) fail("expected a save envelope");
	if (
		envelope.schemaVersion === LEGACY_SAVE_SCHEMA_VERSION ||
		envelope.schemaVersion === PREVIOUS_SAVE_SCHEMA_VERSION
	) {
		const legacyState = record(envelope.state);
		if (legacyState?.phase === "auction" || legacyState?.phase === "trade")
			fail("pending auctions and trades require schema v3");
		return {
			state: validateGameState(envelope.state, {
				legacyControllers: envelope.schemaVersion === LEGACY_SAVE_SCHEMA_VERSION,
			}),
			migrated: true,
		};
	}
	if (envelope.schemaVersion !== SAVE_SCHEMA_VERSION) fail("incompatible schema version");
	return { state: validateGameState(envelope.state), migrated: false };
}

export function parseSave(value: unknown): GameState {
	return parseSaveWithMigration(value).state;
}

function fail(message: string): never {
	throw new Error(`Invalid game state: ${message}`);
}
