import { getWarpPath } from "./engine/board";
import type { DicePair, MovementResult } from "./engine/types";

export const MOTION = {
	diceTumble: 650,
	diceSettle: 180,
	hop: 160,
	arrival: 180,
	warp: 750,
	capture: 800,
	flyby: 600,
} as const;

export type SpecialEffect = "warp" | "capture";
export type FlightMode = "hop-a" | "hop-b" | "warp" | "capture" | null;

export interface MotionPlan {
	diceTumble: number;
	diceSettle: number;
	hop: number;
	arrival: number;
	special: SpecialEffect | null;
	specialPre: number;
	specialPost: number;
	total: number;
}

export interface FlightEffect {
	type: SpecialEffect;
	entry: number;
	exit: number;
	phase: "pre" | "post";
}

/** Delay from the end of the dice beats until the Earth pass should be shown. */
export function getFlybyDelay(move: MovementResult | null, plan: MotionPlan): number | null {
	if (!move || move.earthGrants <= 0 || plan.total === 0) return null;
	const ordinaryEarth = move.path.indexOf(0);
	if (ordinaryEarth >= 0) return ordinaryEarth * plan.hop;
	if (!move.warp) return null;

	const entry = move.path[move.path.length - 1] ?? move.from;
	const warpPath = getWarpPath(entry);
	const earthStep = warpPath.indexOf(0);
	if (earthStep < 0) return null;
	const approach = move.path.length * plan.hop;
	return approach + Math.floor((plan.specialPost * earthStep) / warpPath.length);
}

/** All durations are milliseconds. Special effects open during the approach. */
export function getMotionPlan(move: MovementResult | null, reduced: boolean): MotionPlan {
	if (reduced) {
		return {
			diceTumble: 0,
			diceSettle: 0,
			hop: 0,
			arrival: 0,
			special: null,
			specialPre: 0,
			specialPost: 0,
			total: 0,
		};
	}
	const special: SpecialEffect | null = move?.warp ? "warp" : move?.captured ? "capture" : null;
	const specialDuration =
		special === "warp" ? MOTION.warp : special === "capture" ? MOTION.capture : 0;
	const approach = (move?.path.length ?? 0) * MOTION.hop;
	const specialPre = special ? Math.min(special === "warp" ? 500 : 550, approach) : 0;
	const specialPost = special ? specialDuration - specialPre : 0;
	return {
		diceTumble: MOTION.diceTumble,
		diceSettle: MOTION.diceSettle,
		hop: MOTION.hop,
		arrival: MOTION.arrival,
		special,
		specialPre,
		specialPost,
		total: MOTION.diceTumble + MOTION.diceSettle + approach + specialPost + MOTION.arrival,
	};
}

export function randomDice(): DicePair {
	const die = () => Math.floor(Math.random() * 6) + 1;
	return [die(), die()];
}

/** Cancellable timer session; every pending wait resolves false on cancellation. */
export class ChoreographyRunner {
	private active = false;
	private generation = 0;
	private timers = new Map<ReturnType<typeof setTimeout>, () => void>();

	begin(): void {
		this.cancel();
		this.active = true;
		this.generation += 1;
	}

	cancel(): void {
		this.active = false;
		this.generation += 1;
		for (const [timer, resolve] of this.timers) {
			clearTimeout(timer);
			resolve();
		}
		this.timers.clear();
	}

	async wait(duration: number): Promise<boolean> {
		if (!this.active) return false;
		if (duration <= 0) return true;
		const generation = this.generation;
		return new Promise<boolean>((resolve) => {
			const timer = setTimeout(() => {
				this.timers.delete(timer);
				resolve(this.active && generation === this.generation);
			}, duration);
			this.timers.set(timer, () => resolve(false));
		});
	}
}
