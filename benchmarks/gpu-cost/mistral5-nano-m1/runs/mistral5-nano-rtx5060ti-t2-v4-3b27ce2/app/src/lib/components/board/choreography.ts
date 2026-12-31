import type {
	DiceRoll,
	MovementEvent,
	MovementReceipt,
	Player,
	SpaceIndex,
} from "$lib/engine/types";

export const MOTION = {
	dice: 650,
	settle: 180,
	hop: 160,
	arrival: 180,
	earth: 600,
	warp: 750,
	capture: 700,
	warpOverlap: 300,
	captureOverlap: 250,
	maxTurn: 3_200,
} as const;

export type SpecialEffect = "warp" | "black-hole";

export interface SpecialTimeline {
	type: SpecialEffect;
	startMs: number;
	endMs: number;
	transitionMs: number;
}

export interface EarthTimeline {
	amount: number;
	startMs: number;
	durationMs: number;
	eventIndex: number;
}

export interface ChoreographyTimeline {
	flightMs: number;
	/** When the arrival pulse starts, relative to the beginning of flight. */
	arrivalMs: number;
	special: SpecialTimeline | null;
	earth: EarthTimeline[];
	totalMs: number;
}

export interface ChoreographyFrame {
	positions: Record<number, SpaceIndex>;
	dice: DiceRoll | null;
	tumbling: boolean;
	hopping: boolean;
	hopIndex: number;
	effect: SpecialEffect | null;
	warping: boolean;
	earthAmount: number | null;
	arrival: SpaceIndex | null;
	/** Display-only capture state; settled player flags are not authoritative mid-flight. */
	capturedPlayerIds: number[];
	/** Receipt event indexes revealed so far, in receipt order. */
	dispatchedEventIndexes: number[];
	/** Whether Mission Dispatch may announce the final docking. */
	docked: boolean;
}

export function isCapturing(
	frame: ChoreographyFrame,
	playerId: number,
	activePlayerId: number | null,
	spaceIndex: SpaceIndex,
): boolean {
	return (
		frame.effect === "black-hole" &&
		spaceIndex === 14 &&
		playerId === activePlayerId &&
		frame.positions[playerId] === spaceIndex &&
		frame.capturedPlayerIds.includes(playerId)
	);
}

function specialTimeline(
	type: SpecialEffect,
	flightMs: number,
	durationMs: number,
	overlapMs: number,
): SpecialTimeline {
	const startMs = Math.max(0, flightMs - overlapMs);
	const endMs = startMs + durationMs;
	return { type, startMs, endMs, transitionMs: Math.max(0, endMs - flightMs) };
}

/** Pure timing model shared by the queue and deterministic timing tests. */
export function getChoreographyTimeline(receipt: MovementReceipt): ChoreographyTimeline {
	const flightMs = receipt.steps.length * MOTION.hop;
	const special = receipt.warp
		? specialTimeline("warp", flightMs, MOTION.warp, MOTION.warpOverlap)
		: receipt.capture
			? specialTimeline("black-hole", flightMs, MOTION.capture, MOTION.captureOverlap)
			: null;
	const earth = receipt.events.flatMap((event, eventIndex): EarthTimeline[] => {
		if (event.type !== "earth") return [];
		const startMs = event.duringWarp
			? (special?.startMs ?? flightMs)
			: event.stepIndex * MOTION.hop;
		return [{ amount: event.amount, startMs, durationMs: MOTION.earth, eventIndex }];
	});
	const normalEnd = flightMs + MOTION.arrival;
	const specialEnd = special?.endMs ?? 0;
	// Special effects overlap the approach, but the destination still gets a
	// readable arrival beat before the queue settles.
	const arrivalMs = special ? Math.max(flightMs, special.endMs - MOTION.arrival) : flightMs;
	const earthEnd = earth.reduce(
		(latest, event) => Math.max(latest, event.startMs + event.durationMs),
		0,
	);
	const flightAndEffects = Math.max(normalEnd, specialEnd, earthEnd, arrivalMs + MOTION.arrival);
	return {
		flightMs,
		arrivalMs,
		special,
		earth,
		totalMs: MOTION.dice + MOTION.settle + flightAndEffects,
	};
}

export function positionsFor(players: readonly Player[]): Record<number, SpaceIndex> {
	const positions: Record<number, SpaceIndex> = {};
	for (const player of players) positions[player.id] = player.position;
	return positions;
}

export function capturedPlayerIdsFor(
	players: readonly Player[],
	receipt: MovementReceipt | null = null,
): number[] {
	const pendingCaptureId = receipt?.capture ? receipt.playerId : null;
	return players
		.filter((player) => player.inBlackHole && player.id !== pendingCaptureId)
		.map((player) => player.id);
}

/** The single frame initializer for settled and in-flight display states. */
export function createIdleFrame(
	players: readonly Player[],
	receipt: MovementReceipt | null = null,
	dice: DiceRoll | null = null,
): ChoreographyFrame {
	return {
		positions: positionsFor(players),
		dice: dice ? { ...dice } : null,
		tumbling: false,
		hopping: false,
		hopIndex: -1,
		effect: null,
		warping: false,
		earthAmount: null,
		arrival: null,
		capturedPlayerIds: capturedPlayerIdsFor(players),
		dispatchedEventIndexes: receipt ? receipt.events.map((_, index) => index) : [],
		docked: receipt !== null,
	};
}

function copyFrame(frame: ChoreographyFrame): ChoreographyFrame {
	return {
		...frame,
		positions: { ...frame.positions },
		dice: frame.dice ? { ...frame.dice } : null,
		capturedPlayerIds: [...frame.capturedPlayerIds],
		dispatchedEventIndexes: [...frame.dispatchedEventIndexes],
	};
}

type Timer = ReturnType<typeof setTimeout>;
type FrameListener = (frame: ChoreographyFrame) => void;

/**
 * Timer-based view director. All timers are owned by this queue and are cleared on
 * cancellation, fast-forward, reset, or unmount. The engine has already settled.
 */
export class ChoreographyQueue {
	private readonly timers = new Set<Timer>();
	private readonly timeline: ChoreographyTimeline;
	private frame: ChoreographyFrame;
	private cancelled = false;
	private finished = false;
	private earthPulse = 0;

	constructor(
		private readonly players: readonly Player[],
		private readonly receipt: MovementReceipt,
		private readonly reducedMotion: boolean,
		private readonly onFrame: FrameListener,
		private readonly onComplete: () => void,
	) {
		this.timeline = getChoreographyTimeline(receipt);
		const initialFrame = createIdleFrame(players, null, receipt.dice);
		// `players` is the settled engine snapshot. The active ship and its capture
		// state must still appear at the receipt start during dice and flight.
		initialFrame.positions[receipt.playerId] = receipt.start;
		initialFrame.capturedPlayerIds = capturedPlayerIdsFor(players, receipt);
		this.frame = initialFrame;
	}

	start(): void {
		if (this.cancelled || this.finished) return;
		if (this.reducedMotion) {
			this.finish();
			return;
		}
		this.frame.tumbling = true;
		this.emit();
		this.at(MOTION.dice, () => {
			this.frame.tumbling = false;
			this.emit();
		});

		const flightStart = MOTION.dice + MOTION.settle;
		this.scheduleFlight(flightStart);
		this.scheduleEffects(flightStart);
		this.at(this.timeline.totalMs, () => this.finish());
	}

	fastForward(): void {
		if (!this.cancelled && !this.finished) this.finish();
	}

	cancel(): void {
		if (this.cancelled) return;
		this.cancelled = true;
		this.earthPulse += 1;
		this.clearTimers();
	}

	private scheduleFlight(flightStart: number): void {
		const immediateEventIndexes = this.receipt.events.flatMap((event, index) =>
			event.type === "escape" || event.type === "hold" ? [index] : [],
		);
		if (immediateEventIndexes.length > 0) {
			this.at(flightStart, () => {
				for (const index of immediateEventIndexes) this.dispatch(index);
				this.emit();
			});
		}
		const captureEventIndex = this.receipt.events.findIndex((event) => event.type === "black-hole");
		this.receipt.steps.forEach((step, stepIndex) => {
			const startMs = flightStart + stepIndex * MOTION.hop;
			this.at(startMs, () => {
				this.frame.positions[this.receipt.playerId] = step.to;
				this.frame.hopping = true;
				this.frame.hopIndex = stepIndex;
				if (this.receipt.capture && stepIndex === this.receipt.steps.length - 1) {
					if (!this.frame.capturedPlayerIds.includes(this.receipt.playerId)) {
						this.frame.capturedPlayerIds.push(this.receipt.playerId);
					}
					if (captureEventIndex >= 0) this.dispatch(captureEventIndex);
				}
				this.emit();
			});
			this.at(startMs + MOTION.hop, () => {
				this.frame.hopping = false;
				this.emit();
			});
		});
		this.at(flightStart + this.timeline.arrivalMs, () => {
			if (this.timeline.special?.type === "warp") {
				this.frame.positions[this.receipt.playerId] = this.receipt.end;
				this.frame.warping = false;
			}
			this.frame.arrival = this.receipt.end;
			this.frame.docked = true;
			this.emit();
		});
	}

	private scheduleEffects(flightStart: number): void {
		const special = this.timeline.special;
		if (special) {
			this.at(flightStart + special.startMs, () => {
				this.frame.effect = special.type;
				this.emit();
			});
			this.at(flightStart + this.timeline.flightMs, () => {
				this.frame.warping = special.type === "warp";
				if (special.type === "warp") {
					const warpEventIndex = this.receipt.events.findIndex((event) => event.type === "warp");
					if (warpEventIndex >= 0) this.dispatch(warpEventIndex);
				}
				this.emit();
			});
			this.at(flightStart + special.endMs, () => {
				this.frame.warping = false;
				this.frame.effect = null;
				this.emit();
			});
		}
		for (const earth of this.timeline.earth) {
			this.at(flightStart + earth.startMs, () => {
				const pulse = ++this.earthPulse;
				this.dispatch(earth.eventIndex);
				this.frame.earthAmount = earth.amount;
				this.emit();
				this.at(earth.durationMs, () => {
					if (pulse !== this.earthPulse) return;
					this.frame.earthAmount = null;
					this.emit();
				});
			});
		}
	}

	private dispatch(eventIndex: number): void {
		if (!this.frame.dispatchedEventIndexes.includes(eventIndex)) {
			this.frame.dispatchedEventIndexes.push(eventIndex);
		}
	}

	private at(durationMs: number, callback: () => void): void {
		if (this.cancelled || this.finished) return;
		const timer: Timer = setTimeout(
			() => {
				this.timers.delete(timer);
				if (!this.cancelled && !this.finished) callback();
			},
			Math.max(0, durationMs),
		);
		this.timers.add(timer);
	}

	private emit(): void {
		if (!this.cancelled) this.onFrame(copyFrame(this.frame));
	}

	private finish(): void {
		if (this.cancelled || this.finished) return;
		this.clearTimers();
		this.frame = createIdleFrame(this.players, this.receipt, this.receipt.dice);
		this.finished = true;
		this.emit();
		this.onComplete();
	}

	private clearTimers(): void {
		for (const timer of this.timers) clearTimeout(timer);
		this.timers.clear();
	}
}

/** Type guard used by view code when reading receipt events. */
export function isEarthEvent(
	event: MovementEvent,
): event is Extract<MovementEvent, { type: "earth" }> {
	return event.type === "earth";
}
