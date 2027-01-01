/** Budget-aware choreography timing.
 *
 * Worst-case total (dice + flight + warp/black-hole + arrival) stays <= 3200ms.
 * The per-tile floor (160ms) and special-beat minima (warp 750ms, black hole
 * 700ms) cannot all fit sequentially in 3200ms for a 12-step special move
 * (650 + 12*160 + 750 + 180 = 3500), so a special beat opens during the final
 * steps: `specialOverlapMs` of it runs concurrently with the flight and only
 * the remainder is awaited after landing. `totalMs` is the real sequential
 * wait, overlap already deducted.
 */

export const CHOREOGRAPHY_BUDGET_MS = 3200;
export const DICE_MS = 650;
export const WARP_MS = 850;
export const ARRIVAL_MS = 180;
export const BLACK_HOLE_MS = 800;
export const STEP_MIN_MS = 160;
export const STEP_MAX_MS = 220;

export interface FlightPlan {
	diceMs: number;
	stepMs: number;
	warpMs: number;
	blackHoleMs: number;
	/** Special-beat duration already running concurrently with the final steps. */
	specialOverlapMs: number;
	arrivalMs: number;
	totalMs: number;
}

export function planFlight(total: number, willWarp = false, willTrap = false): FlightPlan {
	const steps = Math.max(1, Math.min(12, total));
	const specialMs = willWarp ? WARP_MS : willTrap ? BLACK_HOLE_MS : 0;
	const stepMs = Math.min(
		STEP_MAX_MS,
		Math.max(
			STEP_MIN_MS,
			Math.floor((CHOREOGRAPHY_BUDGET_MS - DICE_MS - ARRIVAL_MS - specialMs) / steps),
		),
	);
	const specialOverlapMs = Math.max(
		0,
		DICE_MS + stepMs * steps + specialMs + ARRIVAL_MS - CHOREOGRAPHY_BUDGET_MS,
	);
	return {
		diceMs: DICE_MS,
		stepMs,
		warpMs: willWarp ? WARP_MS : 0,
		blackHoleMs: willTrap ? BLACK_HOLE_MS : 0,
		specialOverlapMs,
		arrivalMs: ARRIVAL_MS,
		totalMs: DICE_MS + stepMs * steps + specialMs - specialOverlapMs + ARRIVAL_MS,
	};
}

/** Parse `?dice=3,4;6,6` into a roll queue. Malformed entries are skipped. */
export function parseDiceQueue(raw: string | null): Array<readonly [number, number]> {
	if (!raw) return [];
	const queue: Array<readonly [number, number]> = [];
	for (const entry of raw.split(";")) {
		const parts = entry.split(",");
		if (parts.length !== 2) continue;
		const a = Number(parts[0]);
		const b = Number(parts[1]);
		if (Number.isInteger(a) && Number.isInteger(b) && a >= 1 && a <= 6 && b >= 1 && b <= 6) {
			queue.push([a, b]);
		}
	}
	return queue;
}
