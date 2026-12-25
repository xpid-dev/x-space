/** Rounds of baseline rent before the late-game Market Surge begins. */
export const RENT_SURGE_START_ROUND = 3;
/** Every N rounds after the surge starts, the rent multiplier rises by 1. */
export const RENT_SURGE_INTERVAL = 2;

/**
 * Transparent late-game escalation: base rent is multiplied by ×1 in rounds
 * 1–2, ×2 in rounds 3–4, ×3 in rounds 5–6, and so on (+1× every two rounds).
 * Rounds are 1-indexed, so the multiplier is `ceil(round / 2)`.
 */
export function rentEscalationMultiplier(round: number): number {
	const safeRound = Number.isFinite(round) ? Math.max(1, Math.floor(round)) : 1;
	if (safeRound < RENT_SURGE_START_ROUND) return 1;
	return 1 + Math.floor((safeRound - RENT_SURGE_START_ROUND) / RENT_SURGE_INTERVAL) + 1;
}
