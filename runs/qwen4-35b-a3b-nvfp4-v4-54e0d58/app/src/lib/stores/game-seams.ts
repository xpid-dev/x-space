import { game } from "./game.svelte";
import {
	type OwnershipPatch,
	withCredits,
	withOwnerPatches,
	withPosition,
	withRound,
} from "./test-hooks";

/**
 * Test-only deterministic setup hooks for the E2E seam (?test=1) and the
 * store unit tests. Extracted from GameStore (RFC M7: keep the class under
 * the LOC ratchet): each hook patches the live state through the pure
 * test-hooks builders, then autosaves so a reload sees the same match.
 */

export function seamSetCredits(playerId: string, credits: number): void {
	if (!game.state) return;
	game.state = withCredits(game.state, playerId, credits);
	game.persistNow();
}

export function seamSetPosition(playerId: string, pos: number): void {
	if (!game.state) return;
	game.state = withPosition(game.state, playerId, pos);
	game.persistNow();
}

/** Grant ownership records (replacing any the player already holds). */
export function seamSetOwnership(playerId: string, spaces: readonly OwnershipPatch[]): void {
	if (!game.state) return;
	game.state = withOwnerPatches(game.state, playerId, spaces);
	game.persistNow();
}

/** Set the round counter (Turn Limit E2E jumps near the ceiling). */
export function seamSetRound(round: number): void {
	if (!game.state) return;
	game.state = withRound(game.state, round);
	game.persistNow();
}
