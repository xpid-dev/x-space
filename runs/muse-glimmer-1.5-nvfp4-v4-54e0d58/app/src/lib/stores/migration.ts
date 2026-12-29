import { isRecord } from "./validation-helpers";

/**
 * Lossless v1 → v2 migration: every legacy seat becomes Human with no AI
 * profile. Everything else (pending action, decks, ownership, log) is
 * carried over verbatim, then re-validated by the single v2 validator in
 * persistence.ts.
 */
export function migrateV1State(value: unknown): unknown {
	if (!isRecord(value) || !Array.isArray(value.players)) return null;
	const players = value.players.map((player) =>
		isRecord(player) ? { ...player, controller: "human", aiProfile: null } : player,
	);
	return { ...value, players };
}

/**
 * Lossless v2 → v3 migration: v3 only adds the `pendingTrade` slot (always
 * null for a v2 save, which predates trading) and auction pendings, which
 * v2 saves cannot contain. Everything else is carried over verbatim, then
 * re-validated by the single v3 validator in persistence.ts. Chain:
 * v1 → migrateV1State → migrateV2State → v3.
 */
export function migrateV2State(value: unknown): unknown {
	if (!isRecord(value)) return null;
	return { ...value, pendingTrade: null };
}
