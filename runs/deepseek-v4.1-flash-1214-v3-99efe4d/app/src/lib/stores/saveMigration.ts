import type { AiProfile, SeatController } from "$lib/engine/types";

export const LEGACY_SAVE_SCHEMA_VERSION = 1;
export const AI_SAVE_SCHEMA_VERSION = 2;
export const SAVE_SCHEMA_VERSION = 3;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function withLegacySeat(entry: unknown): unknown {
	if (!isRecord(entry)) return entry;
	if (entry.controller !== undefined || entry.aiProfile !== undefined) return entry;
	return {
		...entry,
		controller: "human" satisfies SeatController,
		aiProfile: null satisfies AiProfile | null,
	};
}

function migratePlayerList(value: unknown): unknown {
	if (!Array.isArray(value)) return value;
	return value.map(withLegacySeat);
}

/**
 * Lossless non-throwing v1 → v2 migration. Legacy seats (which predate seat
 * controllers) default to Human with no AI profile. Always targets v2 so the
 * 1 → 2 → 3 chain runs before the v3 validator.
 */
export function migrateV1ToV2(raw: unknown): unknown {
	if (!isRecord(raw) || raw.schemaVersion !== LEGACY_SAVE_SCHEMA_VERSION) return raw;
	const state = isRecord(raw.state)
		? { ...raw.state, players: migratePlayerList(raw.state.players) }
		: raw.state;
	const lastConfig = isRecord(raw.lastConfig)
		? { ...raw.lastConfig, players: migratePlayerList(raw.lastConfig.players) }
		: raw.lastConfig;
	return { ...raw, schemaVersion: AI_SAVE_SCHEMA_VERSION, state, lastConfig };
}

/**
 * Lossless non-throwing v2 → v3 migration. Adds the pending auction/trade
 * fields as null while preserving every existing save field untouched.
 */
export function migrateV2ToV3(raw: unknown): unknown {
	if (!isRecord(raw) || raw.schemaVersion !== AI_SAVE_SCHEMA_VERSION) return raw;
	const state = isRecord(raw.state)
		? { ...raw.state, pendingAuction: null, pendingTrade: null }
		: raw.state;
	return { ...raw, schemaVersion: SAVE_SCHEMA_VERSION, state };
}
