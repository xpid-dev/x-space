import { EARTH_INDEX } from "$lib/engine/rules";
import type { MoveTrace, Player } from "$lib/engine/types";

export type BoardEffect = "earth" | "warp" | "capture" | null;

export interface EarthPulseView {
	readonly id: number;
}

export interface SpecialEffectView {
	readonly kind: "warp" | "capture";
}

export function boardEffectFor(
	index: number,
	trace: MoveTrace | null,
	fx: SpecialEffectView | null,
	earthPulse: EarthPulseView | null,
): BoardEffect {
	if (earthPulse && index === EARTH_INDEX) return "earth";
	if (fx?.kind === "warp" && trace?.wormhole) {
		if (index === trace.wormhole.entry || index === trace.wormhole.exit) return "warp";
	}
	if (fx?.kind === "capture" && trace?.capture?.space === index) return "capture";
	return null;
}

export function shouldRestInOrbit(player: Pick<Player, "inBlackHole">): boolean {
	return player.inBlackHole;
}
