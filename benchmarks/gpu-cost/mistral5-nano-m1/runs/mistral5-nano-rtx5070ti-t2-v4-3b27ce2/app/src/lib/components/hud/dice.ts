import type { DiceRoll, Die } from "$lib/engine/types";

export interface DieOrientation {
	readonly x: string;
	readonly y: string;
}

const orientations: Record<Die, DieOrientation> = {
	1: { x: "0deg", y: "0deg" },
	2: { x: "0deg", y: "-90deg" },
	3: { x: "0deg", y: "180deg" },
	4: { x: "0deg", y: "90deg" },
	5: { x: "-90deg", y: "0deg" },
	6: { x: "90deg", y: "0deg" },
};

export function dieOrientation(die: Die): DieOrientation {
	return orientations[die];
}

export function rollTotalVisible(phase: string, roll: DiceRoll | null): boolean {
	return roll !== null && phase !== "tumble";
}

export type DiceAnimation = "tumble" | "lock" | null;

export function diceAnimationFor(phase: string, reducedMotion = false): DiceAnimation {
	if (reducedMotion) return null;
	if (phase === "tumble") return "tumble";
	if (phase === "dice-settle") return "lock";
	return null;
}
