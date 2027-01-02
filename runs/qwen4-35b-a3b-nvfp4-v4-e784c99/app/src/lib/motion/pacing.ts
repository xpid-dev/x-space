/**
 * Turn choreography pacing budgets — pure math, no DOM (docs/DESIGN-BRIEF.md §5).
 *
 * Scaling policy (resolves the literal per-beat maxima vs. the ≤3.2s
 * worst-case ceiling): a fixed total envelope of TURN_CEILING_MS. Per-hop
 * flight duration is derived from the tile count (clamped toward the
 * 160–220ms readability band); tumble/hold compress for long flights; the
 * special beat (warp/capture) absorbs whatever envelope time remains.
 *
 * Enhanced Visuals reconciliation (M5): the DESIGN-BRIEF set-piece bands
 * (warp 750–950ms, capture 700–900ms) cannot coexist with a 12-step
 * flight, an uncompressed tumble/hold stack, AND a separate arrival pause
 * inside the 3.2s envelope. The enhanced special path therefore folds the
 * arrival read into the special's spin-up (arrival = 0 — the vortex
 * spin-up / accretion flare IS the arrival drama) and compresses
 * tumble/hold toward floors. The hop band never drops below HOP_MIN_MS.
 */

export const TURN_CEILING_MS = 3200;

export const HOP_MIN_MS = 160;
export const HOP_MAX_MS = 220;

/** Enhanced set-piece bands (DESIGN-BRIEF §5 beats 3–4). */
export const ENHANCED_WARP_MIN_MS = 750;
export const ENHANCED_WARP_MAX_MS = 950;
export const ENHANCED_CAPTURE_MIN_MS = 700;
export const ENHANCED_CAPTURE_MAX_MS = 900;

export interface Pacing {
	/** Dice tumble before the settle hold. */
	readonly tumble: number;
	/** Brief landing recoil hold after the dice settle. */
	readonly hold: number;
	/** Per-tile ship hop duration. */
	readonly hop: number;
	/** Arrival beat (0 when folded into an enhanced special spin-up). */
	readonly arrival: number;
	/** Wormhole warp beat (0 when no warp fires). */
	readonly warp: number;
	/** Black Hole capture spiral beat (0 when no capture fires). */
	readonly capture: number;
	/** Earth flyby badge — runs concurrently with the flight, never blocks. */
	readonly flyby: number;
	/** Total critical-path duration in ms (≤ TURN_CEILING_MS for sane inputs). */
	readonly total: number;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/**
 * Enhanced special path: fold the arrival read into the set-piece, compress
 * tumble/hold for long flights, and size the special inside its band.
 */
function enhancedSpecialPlan(tiles: number, warp: boolean, capture: boolean): Pacing {
	const specialMin = warp ? ENHANCED_WARP_MIN_MS : ENHANCED_CAPTURE_MIN_MS;
	const specialMax = warp ? ENHANCED_WARP_MAX_MS : ENHANCED_CAPTURE_MAX_MS;
	// Compression tiers keep 11–12-step specials inside the envelope.
	const tumble = tiles >= 11 ? 380 : tiles >= 8 ? 480 : 640;
	const hold = tiles >= 11 ? 140 : tiles >= 8 ? 160 : 180;
	const fixed = tumble + hold;
	const hop = clamp((TURN_CEILING_MS - fixed - specialMin) / tiles, HOP_MIN_MS, HOP_MAX_MS);
	const beat = clamp(TURN_CEILING_MS - fixed - tiles * hop, specialMin, specialMax);
	return {
		tumble,
		hold,
		hop,
		arrival: 0, // folded into the special's spin-up
		warp: warp ? beat : 0,
		capture: capture ? beat : 0,
		flyby: 700,
		total: fixed + tiles * hop + beat,
	};
}

/**
 * Plans a turn's beat durations.
 * @param steps tiles the ship physically hops (1–12 for a 2d6 roll).
 * @param warp true when the landing warps through a wormhole.
 * @param capture true when the landing traps the ship in the Black Hole.
 * @param enhanced Enhanced Visuals set-piece bands (M5); default Classic.
 */
export function planPacing(
	steps: number,
	warp: boolean,
	capture: boolean,
	enhanced = false,
): Pacing {
	const tiles = clamp(Math.round(steps), 1, 12);
	if (enhanced && (warp || capture)) return enhancedSpecialPlan(tiles, warp, capture);

	// Compress tumble/hold/arrival for long flights so the envelope holds.
	const heavy = tiles >= 10;
	const tumble = heavy ? 480 : tiles >= 8 ? 620 : 760;
	const hold = heavy ? 180 : 200;
	const arrival = heavy ? 200 : 220;
	const fixed = tumble + hold + arrival;

	const specialMin = warp ? 420 : capture ? 350 : 0;
	const specialMax = warp ? 800 : capture ? 700 : 0;
	// Reserve room for the special beat, then size hops inside the band.
	const hop = clamp((TURN_CEILING_MS - fixed - specialMin) / tiles, HOP_MIN_MS, HOP_MAX_MS);
	const special = clamp(TURN_CEILING_MS - fixed - tiles * hop, specialMin, specialMax);

	const total = fixed + tiles * hop + special;
	return {
		tumble,
		hold,
		hop,
		arrival,
		warp: warp ? special : 0,
		capture: capture ? special : 0,
		flyby: 700,
		total,
	};
}

/** Instant 0ms pacing under prefers-reduced-motion. */
export function instantPacing(): Pacing {
	return {
		tumble: 0,
		hold: 0,
		hop: 0,
		arrival: 0,
		warp: 0,
		capture: 0,
		flyby: 0,
		total: 0,
	};
}
