import { DEFAULT_SHIPS, type ShipConfig } from "$lib/engine/types";

/**
 * QA-1 (M5 round 1): a hull color may be worn by exactly one ship — duplicate
 * colors render pixel-identical tokens at Earth and on shared tiles.
 * Deterministically reassigns any duplicate hull to the first unused
 * DEFAULT_SHIPS color (4 defaults >= 4-player crew, so a fix always exists).
 * Pure: same inputs always yield the same roster, so rematch replays are
 * stable and the engine stays untouched. Kept in its own module so
 * `game.svelte.ts` stays lean against the LOC ratchet.
 */
export function normalizeShips(
	ships: readonly ShipConfig[] | undefined,
	playerCount: number,
): readonly ShipConfig[] | undefined {
	if (ships === undefined) return undefined;
	const used = new Set<string>();
	const result: ShipConfig[] = [];
	for (let i = 0; i < playerCount; i++) {
		const ship = ships[i] ?? DEFAULT_SHIPS[i] ?? (DEFAULT_SHIPS[0] as ShipConfig);
		let color = ship.color;
		if (used.has(color)) {
			const fallback = DEFAULT_SHIPS.find((d) => !used.has(d.color)) ?? DEFAULT_SHIPS[0];
			color = fallback.color;
		}
		used.add(color);
		result.push(color === ship.color ? ship : { ...ship, color });
	}
	return result;
}
