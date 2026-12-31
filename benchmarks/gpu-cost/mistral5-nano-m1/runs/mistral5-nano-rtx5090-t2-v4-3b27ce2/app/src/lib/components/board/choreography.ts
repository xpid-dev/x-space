import type { DiceRoll, MoveResult, SpaceIndex } from "$lib/engine/types";
import type { SpecialEffect } from "./layout";

export type DicePhase = "idle" | "tumble" | "settle";
export type HopKind = "hop" | "warp" | "capture";

export interface ChoreographyHooks {
	reducedMotion: () => boolean;
	dice: (roll: DiceRoll, phase: DicePhase) => void;
	captureToken: (playerId: number) => DOMRect | null;
	/** Instantly reveal a token and its dock anchor (used by reduced motion). */
	moveToken: (playerId: number, position: SpaceIndex) => Promise<void>;
	/** Move only the flight anchor; the revealed tile stays behind until landing. */
	anchorToken: (playerId: number, position: SpaceIndex) => Promise<void>;
	/** Reveal a landed tile without moving the flight anchor. */
	revealToken: (playerId: number, position: SpaceIndex) => Promise<void>;
	hopToken: (
		playerId: number,
		from: DOMRect | null,
		duration: number,
		kind: HopKind,
		waypoints?: readonly SpaceIndex[],
	) => void;
	effect: (effect: SpecialEffect, position: SpaceIndex) => void;
	cancelMotion: () => void;
	finish: (playerId: number, position: SpaceIndex) => void;
}

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const HOP_MS = 160;
export const ARRIVAL_MS = 180;
export const WARP_MS = 750;
export const CAPTURE_MS = 800;
export const MAX_TURN_MS = 3200;
const COMPOSITE_HEADROOM_MS = HOP_MS;

export interface ChoreographyPlan {
	readonly mode: "sequential" | "overlap" | "composite";
	readonly foldedHops: number;
}

interface ActiveTurn {
	result: MoveResult;
	playerId: number;
}

function specialDuration(result: MoveResult): number {
	if (result.warp) return WARP_MS;
	if (result.captured) return CAPTURE_MS;
	return 0;
}

/**
 * Choose the least compressed readable timeline that fits the hard ceiling.
 * Composite mode folds trailing approach hops into the special 750/800ms set-piece;
 * its arrival hold remains inside that same duration. Planning reserves one hop of
 * wall-clock headroom, so browser overhead cannot push a legal turn past the ceiling.
 */
export function planTurn(result: MoveResult): ChoreographyPlan {
	const specialMs = specialDuration(result);
	const pathMs = result.path.length * HOP_MS;
	const sequentialMs = DICE_TUMBLE_MS + DICE_SETTLE_MS + pathMs + specialMs + ARRIVAL_MS;
	if (specialMs === 0 || sequentialMs < MAX_TURN_MS) {
		return { mode: "sequential", foldedHops: 0 };
	}
	const overlapMs = DICE_TUMBLE_MS + pathMs + specialMs + ARRIVAL_MS;
	if (overlapMs < MAX_TURN_MS) return { mode: "overlap", foldedHops: 0 };

	let foldedHops = 1;
	while (
		foldedHops < result.path.length &&
		DICE_TUMBLE_MS + (result.path.length - foldedHops) * HOP_MS + specialMs >=
			MAX_TURN_MS - COMPOSITE_HEADROOM_MS
	) {
		foldedHops += 1;
	}
	return { mode: "composite", foldedHops };
}

/** View-only queue. The engine result is final; this class only reveals it legibly. */
export class TurnChoreographer {
	private generation = 0;
	private timers = new Set<ReturnType<typeof setTimeout>>();
	private waiters = new Map<ReturnType<typeof setTimeout>, (cancelled: boolean) => void>();
	private active: ActiveTurn | null = null;
	private deadline = 0;

	constructor(private hooks: ChoreographyHooks) {}

	cancel(): void {
		this.generation += 1;
		this.clearTimers();
		this.active = null;
		this.hooks.cancelMotion();
	}

	async play(result: MoveResult, playerId: number): Promise<void> {
		this.cancel();
		const generation = this.generation;
		this.active = { result, playerId };
		this.deadline = Date.now() + MAX_TURN_MS;

		if (this.hooks.reducedMotion()) {
			this.hooks.dice(result.dice, "idle");
			await this.hooks.moveToken(playerId, result.finalPosition);
			if (this.isCurrent(generation)) this.complete(generation);
			return;
		}

		this.scheduleDeadline(generation);
		const plan = planTurn(result);
		this.hooks.dice(result.dice, "tumble");
		if (!(await this.wait(DICE_TUMBLE_MS, generation))) return;

		let settling: Promise<boolean> | null = null;
		if (plan.mode === "sequential") {
			this.hooks.dice(result.dice, "settle");
			if (!(await this.wait(DICE_SETTLE_MS, generation))) return;
			this.hooks.dice(result.dice, "idle");
		} else {
			settling = this.beginSettle(result.dice, generation);
		}

		const completed =
			plan.mode === "composite"
				? await this.playComposite(result, playerId, generation, plan.foldedHops)
				: await this.playLinear(result, playerId, generation);
		if (!completed) return;
		if (settling && !(await settling)) return;
		this.complete(generation);
	}

	private async playLinear(
		result: MoveResult,
		playerId: number,
		generation: number,
	): Promise<boolean> {
		if (!(await this.playPath(result, playerId, result.path, generation))) return false;

		if (result.warp) {
			const warp = result.warp;
			if (warp.path.includes(0)) this.hooks.effect("earth", 0);
			const previous = this.hooks.captureToken(playerId);
			if (!(await this.anchorToken(playerId, warp.to, generation))) return false;
			this.hooks.hopToken(playerId, previous, WARP_MS, "warp");
			if (!(await this.wait(WARP_MS, generation))) return false;
			if (!(await this.revealToken(playerId, warp.to, generation))) return false;
			this.hooks.effect("warp", warp.to);
			this.hooks.effect("arrival", warp.to);
			return this.wait(ARRIVAL_MS, generation);
		}

		if (result.captured) {
			const previous = this.hooks.captureToken(playerId);
			this.hooks.effect("capture", result.finalPosition);
			this.hooks.hopToken(playerId, previous, CAPTURE_MS, "capture");
			if (!(await this.wait(CAPTURE_MS, generation))) return false;
			this.hooks.effect("arrival", result.finalPosition);
			return this.wait(ARRIVAL_MS, generation);
		}

		this.hooks.effect("arrival", result.finalPosition);
		return this.wait(ARRIVAL_MS, generation);
	}

	private async playComposite(
		result: MoveResult,
		playerId: number,
		generation: number,
		foldedHops: number,
	): Promise<boolean> {
		const split = result.path.length - foldedHops;
		const folded = result.path.slice(split);
		if (!(await this.playPath(result, playerId, result.path.slice(0, split), generation))) {
			return false;
		}

		const specialMs = specialDuration(result);
		const finalPosition = result.warp?.to ?? result.finalPosition;
		const previous = this.hooks.captureToken(playerId);
		if (!(await this.anchorToken(playerId, finalPosition, generation))) return false;
		const kind = result.warp ? "warp" : "capture";
		this.hooks.hopToken(playerId, previous, specialMs, kind, folded);

		if (result.warp) {
			const warp = result.warp;
			for (let index = 0; index < folded.length; index += 1) {
				const position = folded[index];
				if (position === undefined) return false;
				if (folded.length > 1 && index === 1) this.hooks.effect("warp", warp.from);
				if (!(await this.wait(HOP_MS, generation))) return false;
				if (!(await this.revealToken(playerId, position, generation))) return false;
				this.emitEarth(result, position);
				if (folded.length === 1 && position === warp.from) this.hooks.effect("warp", position);
			}
			if (warp.path.includes(0)) this.hooks.effect("earth", 0);
			const flightMs = Math.max(0, specialMs - folded.length * HOP_MS - ARRIVAL_MS);
			if (!(await this.wait(flightMs, generation))) return false;
			if (!(await this.revealToken(playerId, warp.to, generation))) return false;
			this.hooks.effect("warp", warp.to);
			this.hooks.effect("arrival", warp.to);
			return this.wait(ARRIVAL_MS, generation);
		}

		for (let index = 0; index < folded.length; index += 1) {
			const position = folded[index];
			if (position === undefined) return false;
			if (index === (folded.length > 1 ? 1 : 0)) this.hooks.effect("capture", 14);
			if (!(await this.wait(HOP_MS, generation))) return false;
			if (!(await this.revealToken(playerId, position, generation))) return false;
			this.emitEarth(result, position);
		}
		const spiralMs = Math.max(0, specialMs - folded.length * HOP_MS - ARRIVAL_MS);
		if (!(await this.wait(spiralMs, generation))) return false;
		this.hooks.effect("arrival", 14);
		return this.wait(ARRIVAL_MS, generation);
	}

	private async playPath(
		result: MoveResult,
		playerId: number,
		path: readonly SpaceIndex[],
		generation: number,
	): Promise<boolean> {
		for (const position of path) {
			if (!this.canContinue(generation)) return false;
			const previous = this.hooks.captureToken(playerId);
			if (!(await this.anchorToken(playerId, position, generation))) return false;
			this.hooks.hopToken(playerId, previous, HOP_MS, "hop");
			if (!(await this.wait(HOP_MS, generation))) return false;
			if (!(await this.revealToken(playerId, position, generation))) return false;
			this.emitEarth(result, position);
			if (result.warp?.from === position) this.hooks.effect("warp", position);
		}
		return true;
	}

	private emitEarth(result: MoveResult, position: SpaceIndex): void {
		if (
			position === 0 &&
			result.events.some((event) => event.type === "earth" && event.source === "flight")
		) {
			this.hooks.effect("earth", 0);
		}
	}

	private beginSettle(roll: DiceRoll, generation: number): Promise<boolean> {
		this.hooks.dice(roll, "settle");
		return this.wait(DICE_SETTLE_MS, generation).then((completed) => {
			if (completed && this.isCurrent(generation)) this.hooks.dice(roll, "idle");
			return completed;
		});
	}

	private async anchorToken(
		playerId: number,
		position: SpaceIndex,
		generation: number,
	): Promise<boolean> {
		await this.hooks.anchorToken(playerId, position);
		return this.canContinue(generation);
	}

	private async revealToken(
		playerId: number,
		position: SpaceIndex,
		generation: number,
	): Promise<boolean> {
		await this.hooks.revealToken(playerId, position);
		return this.canContinue(generation);
	}

	private scheduleDeadline(generation: number): void {
		const timer = setTimeout(() => {
			this.timers.delete(timer);
			this.expire(generation);
		}, MAX_TURN_MS);
		this.timers.add(timer);
	}

	private wait(duration: number, generation: number): Promise<boolean> {
		if (!this.isCurrent(generation)) return Promise.resolve(false);
		const remaining = this.deadline - Date.now();
		if (remaining <= 0) {
			this.expire(generation);
			return Promise.resolve(false);
		}
		return new Promise((resolve) => {
			const timer = setTimeout(
				() => {
					this.timers.delete(timer);
					this.waiters.delete(timer);
					if (!this.isCurrent(generation)) {
						resolve(false);
						return;
					}
					if (Date.now() >= this.deadline) {
						this.expire(generation);
						resolve(false);
						return;
					}
					resolve(true);
				},
				Math.min(duration, remaining),
			);
			this.timers.add(timer);
			this.waiters.set(timer, resolve);
		});
	}

	private canContinue(generation: number): boolean {
		if (!this.isCurrent(generation)) return false;
		if (Date.now() >= this.deadline) {
			this.expire(generation);
			return false;
		}
		return true;
	}

	private isCurrent(generation: number): boolean {
		return this.generation === generation && this.active !== null;
	}

	private complete(generation: number): void {
		const active = this.active;
		if (!this.isCurrent(generation) || !active) return;
		this.generation += 1;
		this.clearTimers();
		this.active = null;
		this.hooks.finish(active.playerId, active.result.finalPosition);
	}

	private expire(generation: number): void {
		const active = this.active;
		if (!this.isCurrent(generation) || !active) return;
		this.generation += 1;
		this.clearTimers();
		this.active = null;
		this.hooks.cancelMotion();
		this.hooks.finish(active.playerId, active.result.finalPosition);
	}

	private clearTimers(): void {
		for (const timer of this.timers) {
			clearTimeout(timer);
			this.waiters.get(timer)?.(false);
		}
		this.timers.clear();
		this.waiters.clear();
	}
}
