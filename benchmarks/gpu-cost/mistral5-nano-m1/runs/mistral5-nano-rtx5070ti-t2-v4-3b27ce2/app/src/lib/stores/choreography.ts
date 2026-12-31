import { EARTH_INDEX, WORMHOLE_ALPHA_INDEX, WORMHOLE_BETA_INDEX } from "$lib/engine/rules";
import type { MoveTrace } from "$lib/engine/types";

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const HOP_MS = 160;
export const ARRIVAL_MS = 180;
export const WARP_MS = 750;
export const CAPTURE_MS = 700;
export const EARTH_MS = 600;
export const FUEL_MS = 200;

export type TraceEffectKind = "warp" | "capture" | null;

export interface TracePlan {
	readonly effectKind: TraceEffectKind;
	readonly approachHops: number;
	readonly approachMs: number;
	readonly resolveMs: number;
	readonly earthPulseIndex: number;
}

/**
 * Plans view-only beats from the settled engine trace. In particular, a
 * Beta → Alpha grant belongs to the warp, not to the dice path.
 */
export function planTrace(trace: MoveTrace): TracePlan {
	const effectKind: TraceEffectKind = trace.wormhole ? "warp" : trace.capture ? "capture" : null;
	const approachHops = effectKind ? Math.min(trace.path.length, 4) : 0;
	const approachMs = approachHops * HOP_MS;
	const minimumEffectMs = effectKind === "warp" ? WARP_MS : CAPTURE_MS;
	const resolveMs = effectKind
		? Math.max(effectKind === "warp" ? 300 : 260, minimumEffectMs - approachMs)
		: ARRIVAL_MS;

	const earthPathIndex = trace.path.indexOf(EARTH_INDEX);
	let earthPulseIndex = -1;
	if (trace.earthGrants > 0) {
		const betaToAlpha =
			trace.wormhole?.entry === WORMHOLE_BETA_INDEX && trace.wormhole.exit === WORMHOLE_ALPHA_INDEX;
		if (betaToAlpha && trace.path.length > 0) {
			const effectStart = trace.path.length - approachHops;
			const effectMs = approachMs + resolveMs;
			// End within the warp's own deadline while remaining visible through
			// its Earth crossing. Hop quantization never adds a second wait.
			const delay = Math.max(0, Math.floor((effectMs - EARTH_MS) / HOP_MS));
			earthPulseIndex = Math.min(trace.path.length - 1, effectStart + delay);
		} else if (earthPathIndex >= 0) {
			// Start on the approach, but early enough for the 600ms pulse to
			// overlap Earth and finish within the ordinary arrival beat.
			earthPulseIndex = Math.max(0, earthPathIndex - 2);
		}
	}

	return { effectKind, approachHops, approachMs, resolveMs, earthPulseIndex };
}
