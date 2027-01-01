/**
 * View-layer pacing planner. The engine settles synchronously; these timings
 * only pace the animation toward already-settled state.
 *
 * Budget rule (worst case <= 3200ms): dice + settle + per-tile flight + final
 * beat. per-tile stays in the 160-180ms design range (never below 160ms);
 * when a long roll plus a special beat would breach the ceiling, the fixed
 * beats shrink toward their floors (dice 650ms, settle 180ms, special final
 * 450ms) instead of compressing the flight.
 */
export interface ChoreographyPlan {
	diceMs: number;
	settleMs: number;
	perTileMs: number;
	finalMs: number;
	totalMs: number;
}

export const MAX_TURN_MS = 3200;

export function planChoreography(stepCount: number, hasSpecialBeat: boolean): ChoreographyPlan {
	let diceMs = 700;
	let settleMs = 200;
	let finalMs = hasSpecialBeat ? 650 : 200;
	const steps = Math.max(0, stepCount);
	const solvePerTile = () =>
		steps <= 0
			? 160
			: Math.min(
					180,
					Math.max(160, Math.floor((MAX_TURN_MS - diceMs - settleMs - finalMs) / steps)),
				);
	// If even the 160ms/tile floor breaches the ceiling, shrink the fixed
	// beats to their floors (in order) and re-solve per-tile.
	if (diceMs + settleMs + 160 * steps + finalMs > MAX_TURN_MS) diceMs = 650;
	if (diceMs + settleMs + 160 * steps + finalMs > MAX_TURN_MS) settleMs = 180;
	if (diceMs + settleMs + 160 * steps + finalMs > MAX_TURN_MS && hasSpecialBeat) finalMs = 450;
	const perTileMs = solvePerTile();
	return {
		diceMs,
		settleMs,
		perTileMs,
		finalMs,
		totalMs: diceMs + settleMs + perTileMs * steps + finalMs,
	};
}

export function isReducedMotion(): boolean {
	if (typeof window === "undefined") return false;
	const params = new URLSearchParams(window.location.search);
	// E2E seam: settle instantly so assertions never race animation.
	if (params.get("e2e") === "1") return true;
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
