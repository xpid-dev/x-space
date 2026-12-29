import type { AiProfileId, PlayerController } from "$lib/engine/types";

/**
 * Save schema migrations (docs/7-milestone-ai-opponents.md §4, M7 §4):
 * - v1 saves predate AI Pilots, so every legacy seat resumes as a Human on
 *   the conservative baseline (v1 → v2).
 * - v2 saves predate Orbital Auctions & Trading: the M7 fields are injected
 *   as null (v2 → v3), resuming mid-auction-free matches losslessly.
 * The migrations are pure envelope surgery — they inject the new fields and
 * nothing else — so the strict field-by-field v3 validation in save-parse.ts
 * stays the single source of truth for what is lossless: every other field
 * (state, hasRolled, decision, savedAt) passes through verbatim. The parse
 * layer chains v1 → v2 → v3.
 */

/** Legacy seat defaults injected by the v1 → v2 migration. */
export const LEGACY_SEAT_DEFAULTS: Readonly<{
	controller: PlayerController;
	aiProfile: AiProfileId;
}> = {
	controller: "human",
	aiProfile: "conservative",
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Rewrite a v1 save envelope into v2 shape: bump `schema` and inject the seat
 * controller/profile defaults into every player record. Returns null when the
 * payload cannot carry the migration (no state, no players array, or a player
 * that is not a record) — the caller then rejects the save gracefully.
 *
 * Fields already present on a player win over the defaults, so a hand-edited
 * v1 envelope with seat fields keeps them and faces normal v2 validation.
 */
export function migrateV1EnvelopeToV2(
	data: Record<string, unknown>,
): Record<string, unknown> | null {
	if (data.schema !== 1) return null;
	const state = data.state;
	if (!isRecord(state)) return null;
	const players = state.players;
	if (!Array.isArray(players)) return null;
	const migratedPlayers: Record<string, unknown>[] = [];
	for (const player of players) {
		if (!isRecord(player)) return null;
		migratedPlayers.push({ ...LEGACY_SEAT_DEFAULTS, ...player });
	}
	return {
		...data,
		schema: 2,
		state: { ...state, players: migratedPlayers },
	};
}

/**
 * Rewrite a v2 save envelope into v3 shape: bump `schema`, inject the
 * envelope-level pending-trade field (`trade: null`), and inject the
 * engine-side auction field (`state.auction: null`). Returns null when the
 * payload cannot carry the migration (no state record) — the caller then
 * rejects the save gracefully.
 *
 * Fields already present win over the injected nulls, so a hand-edited v2
 * envelope with M7 fields keeps them and faces normal v3 validation.
 */
export function migrateV2EnvelopeToV3(
	data: Record<string, unknown>,
): Record<string, unknown> | null {
	if (data.schema !== 2) return null;
	const state = data.state;
	if (!isRecord(state)) return null;
	return {
		...data,
		schema: 3,
		trade: data.trade ?? null,
		state: { ...state, auction: state.auction ?? null },
	};
}
