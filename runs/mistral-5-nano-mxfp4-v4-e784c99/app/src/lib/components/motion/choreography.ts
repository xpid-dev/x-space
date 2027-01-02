import type { FlightResult, MovementEvent, MovementSegment, SpaceIndex } from "$lib/engine/types";

export const MOTION = {
	diceTumble: 650,
	diceSettle: 180,
	hop: 160,
	arrival: 180,
	warp: 750,
	warpExit: 600,
	capture: 700,
	earth: 600,
	construction: 550,
	cardAnticipation: 180,
	cardFlip: 550,
	dialogEnter: 320,
	dialogExit: 220,
	overlayEnter: 220,
	overlayExit: 200,
	/** Causal turn-settlement ceiling; decorative effect tails are independent. */
	ceiling: 3200,
} as const;

export type ChoreographyPhase = "settled" | "tumbling" | "settling" | "flying";
export type EffectKind = "warp" | "warp-exit" | "capture" | "earth" | "construction";
interface EffectBase {
	playerId: number;
	space: SpaceIndex;
	/** Total visual duration; never a lead-in that moves the triggering event. */
	durationMs?: number;
}

export type EffectPayload =
	| (EffectBase & { kind: "warp"; from: 7 | 21; to: 7 | 21 })
	| (EffectBase & { kind: "warp-exit"; from: 7 | 21; to: 7 | 21 })
	| (EffectBase & { kind: "capture"; space: 14 })
	| (EffectBase & { kind: "earth"; space: 0; amount: number })
	| (EffectBase & { kind: "construction" });

export type ActiveEffect = EffectPayload & { key: number };
export function effectDuration(kind: EffectKind, scale = 1, explicitDuration?: number): number {
	const duration =
		explicitDuration ??
		(kind === "earth"
			? MOTION.earth
			: kind === "warp-exit"
				? MOTION.warpExit
				: kind === "capture"
					? MOTION.capture
					: kind === "construction"
						? MOTION.construction
						: MOTION.warp);
	return duration * scale;
}

export interface MotionPlan {
	/** Causal time to settlement, including dice/reveal but excluding decorative tails. */
	totalMs: number;
	/** Continuous causal runner time after the initial sequence. */
	flightMs: number;
	hopCount: number;
	specialDuration: number;
	hopMs: number;
	sequenceMs: number;
}

interface TimelineBeat {
	segment: MovementSegment;
	index: number;
	startMs: number;
	durationMs: number;
	startEvents: MovementEvent[];
	startEffects: EffectPayload[];
	events: MovementEvent[];
	effects: EffectPayload[];
}

interface MotionTimeline {
	beats: TimelineBeat[];
	finalEvents: MovementEvent[];
	finalEffects: EffectPayload[];
	arrivalAtMs: number;
	flightMs: number;
	specialDuration: number;
}

function eventEffects(events: readonly MovementEvent[]): EffectPayload[] {
	return events.flatMap((event): EffectPayload[] => {
		if (event.type === "earth-grant") {
			return [{ kind: "earth", playerId: event.playerId, space: 0, amount: event.amount }];
		}
		if (event.type === "black-hole-capture") {
			return [{ kind: "capture", playerId: event.playerId, space: 14 }];
		}
		return [];
	});
}

/**
 * Attach every effect to the event that causes it. In particular, warp starts
 * with its warp segment, capture starts after landing, and Earth starts after
 * the grant. No approach timer can make an effect precede its trigger.
 */
function buildTimeline(result: FlightResult): MotionTimeline {
	const beats: TimelineBeat[] = [];
	const attachedEvents = new Set(result.segments.flatMap((segment) => segment.events));
	const unattachedEvents = result.events.filter((event) => !attachedEvents.has(event));
	let elapsedMs = 0;

	for (const [index, segment] of result.segments.entries()) {
		const startEvents = index === 0 ? unattachedEvents : [];
		const startEffects = eventEffects(startEvents);
		if (segment.kind === "warp") {
			startEffects.push({
				kind: "warp",
				playerId: result.playerId,
				space: segment.from,
				from: segment.from,
				to: segment.to,
				durationMs: MOTION.warp,
			});
		}
		const durationMs = segment.kind === "step" ? MOTION.hop : MOTION.warp;
		const effects = eventEffects(segment.events);
		if (segment.kind === "warp") {
			effects.unshift({
				kind: "warp-exit",
				playerId: result.playerId,
				space: segment.to,
				from: segment.from,
				to: segment.to,
			});
		}
		beats.push({
			segment,
			index,
			startMs: elapsedMs,
			durationMs,
			startEvents,
			startEffects,
			events: segment.events,
			effects,
		});
		// A warp is a decorative tail: its causal event is published at entry,
		// while the full portal/streak animation remains in EffectRuntime.
		if (segment.kind === "step") elapsedMs += durationMs;
	}

	const finalEvents = beats.length === 0 ? unattachedEvents : [];
	const finalEffects = beats.length === 0 ? eventEffects(finalEvents) : [];
	const arrivalAtMs = elapsedMs;
	const hasCapture = result.events.some((event) => event.type === "black-hole-capture");
	return {
		beats,
		finalEvents,
		finalEffects,
		arrivalAtMs,
		flightMs: arrivalAtMs + MOTION.arrival,
		specialDuration: result.segments.some((segment) => segment.kind === "warp")
			? MOTION.warp
			: hasCapture
				? MOTION.capture
				: 0,
	};
}

function makePlan(
	result: FlightResult,
	timeline: MotionTimeline,
	includeDice: boolean,
): MotionPlan {
	const sequenceMs = includeDice
		? MOTION.diceTumble + MOTION.diceSettle
		: MOTION.cardAnticipation + MOTION.cardFlip;
	const totalMs = includeDice
		? sequenceMs + timeline.flightMs
		: sequenceMs + Math.max(MOTION.dialogExit, timeline.flightMs);
	if (totalMs > MOTION.ceiling) {
		throw new Error(`Causal motion plan exceeds ${MOTION.ceiling}ms: ${totalMs}ms`);
	}
	return {
		totalMs,
		flightMs: timeline.flightMs,
		hopCount: result.segments.filter((segment) => segment.kind === "step").length,
		specialDuration: timeline.specialDuration,
		hopMs: MOTION.hop,
		sequenceMs,
	};
}

/** Build the single source of truth for both the planner and the runner. */
export function getMotionPlan(result: FlightResult, includeDice = true): MotionPlan {
	return makePlan(result, buildTimeline(result), includeDice);
}

export interface ChoreographyCallbacks {
	onTumbleComplete(): void;
	onFlightStart(): void;
	onSegment(segment: MovementSegment, index: number, durationMs: number): void;
	onEffect(effect: EffectPayload): void;
	onEvent(event: MovementEvent, segment?: MovementSegment): void;
	onArrival(): void;
	onSettled(): void;
}

function wait(duration: number, signal: AbortSignal): Promise<void> {
	if (signal.aborted || duration <= 0) return Promise.resolve();
	return new Promise((resolve) => {
		function finish() {
			clearTimeout(timer);
			signal.removeEventListener("abort", finish);
			resolve();
		}
		const timer = setTimeout(finish, duration);
		signal.addEventListener("abort", finish, { once: true });
	});
}

/** Executes view beats only; the engine result is already settled before play(). */
export class ChoreographyRunner {
	#controller: AbortController | null = null;
	#generation = 0;

	constructor(private readonly callbacks: ChoreographyCallbacks) {}

	play(result: FlightResult, includeDice = true, scale = 1): void {
		this.cancel();
		const generation = ++this.#generation;
		const controller = new AbortController();
		this.#controller = controller;
		void this.run(result, generation, controller.signal, includeDice, scale);
	}

	cancel(): void {
		this.#generation += 1;
		this.#controller?.abort();
		this.#controller = null;
	}

	private isActive(generation: number, signal: AbortSignal): boolean {
		return generation === this.#generation && !signal.aborted;
	}

	private emit(events: readonly MovementEvent[], segment?: MovementSegment): void {
		for (const event of events) this.callbacks.onEvent(event, segment);
	}

	private emitEffects(effects: readonly EffectPayload[]): void {
		for (const effect of effects) this.callbacks.onEffect(effect);
	}

	private async finishArrival(
		durationMs: number,
		generation: number,
		signal: AbortSignal,
	): Promise<void> {
		this.callbacks.onArrival();
		await wait(Math.max(0, durationMs), signal);
		if (this.isActive(generation, signal)) this.callbacks.onSettled();
	}

	private async run(
		result: FlightResult,
		generation: number,
		signal: AbortSignal,
		includeDice: boolean,
		scale: number,
	): Promise<void> {
		try {
			if (includeDice) {
				await wait(MOTION.diceTumble * scale, signal);
				if (!this.isActive(generation, signal)) return;
				this.callbacks.onTumbleComplete();
				await wait(MOTION.diceSettle * scale, signal);
				if (!this.isActive(generation, signal)) return;
			}
			if (!this.isActive(generation, signal)) return;
			const timeline = buildTimeline(result);
			const plan = makePlan(result, timeline, includeDice);
			const runnerFlightMs = includeDice
				? plan.flightMs
				: Math.max(plan.flightMs, MOTION.dialogExit);
			this.callbacks.onFlightStart();
			if (timeline.beats.length === 0) {
				this.emit(timeline.finalEvents);
				this.emitEffects(timeline.finalEffects);
				await this.finishArrival(runnerFlightMs * scale, generation, signal);
				return;
			}
			for (const beat of timeline.beats) {
				this.emit(beat.startEvents, beat.segment);
				this.emitEffects(beat.startEffects);
				this.callbacks.onSegment(
					beat.segment,
					beat.index,
					beat.segment.kind === "warp" ? 0 : beat.durationMs * scale,
				);
				if (beat.segment.kind === "warp") {
					this.emit(beat.events, beat.segment);
					this.emitEffects(beat.effects);
					continue;
				}
				await wait(beat.durationMs * scale, signal);
				if (!this.isActive(generation, signal)) return;
				this.emit(beat.events, beat.segment);
				this.emitEffects(beat.effects);
			}
			await this.finishArrival((runnerFlightMs - timeline.arrivalAtMs) * scale, generation, signal);
		} finally {
			if (generation === this.#generation) this.#controller = null;
		}
	}
}
