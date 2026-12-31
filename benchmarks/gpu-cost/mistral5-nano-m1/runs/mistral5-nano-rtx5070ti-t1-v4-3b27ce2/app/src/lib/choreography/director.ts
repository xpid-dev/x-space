import type {
	Dice,
	GameState,
	MovementEvent,
	MovementSegment,
	Player,
	RollResult,
} from "$lib/engine/types";
import type { EffectKind, FlightFrame, FlightPoint, MotionPhase } from "./types";

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const HOP_MS = 160;
export const ARRIVAL_MS = 180;
export const WARP_MS = 750;
export const CAPTURE_MS = 700;
export const EARTH_PULSE_MS = 650;
export const MAX_TURN_MS = 3200;
// Adjacent 160 ms hop lifts overlap briefly in special approaches. The ship
// remains tile-by-tile, while entry-gated effects retain their full duration.
export const SPECIAL_HOP_INTERVAL_MS = 128;

export interface ChoreographyHooks {
	onVisualState: (state: GameState) => void;
	onFlight: (frame: FlightFrame | null) => void;
	onDice: (dice: Dice) => void;
	onMotion: (phase: MotionPhase) => void;
	onEffect: (kind: EffectKind, index: number | null, targetIndex?: number | null) => void;
	onEffectTarget: (active: boolean) => void;
	onEarthPulse: (active: boolean) => void;
	onSettled: () => void;
	onCancelled: () => void;
}

function specialEffect(result: RollResult): Exclude<EffectKind, "none"> | null {
	for (const event of result.movement.events) {
		if (event.kind === "wormhole") return "warp";
		if (event.kind === "black-hole") return "black-hole";
	}
	return null;
}

function movingPlayer(current: GameState, result: RollResult): Player {
	const player = current.players.find((candidate) => candidate.id === result.movement.playerId);
	if (!player) throw new Error("The moving commander is missing from the visual state.");
	return player;
}

function applyInitialEvents(player: Player, events: readonly MovementEvent[]): void {
	for (const event of events) {
		if (event.kind === "fuel") player.credits -= event.amount;
		if (event.kind === "release") player.status = { kind: "active" };
		if (event.kind === "hold") player.status = { kind: "black-hole", turns: event.turns };
	}
}

function applyEarthAt(
	player: Player,
	position: number,
	segment: MovementSegment["kind"],
	events: readonly MovementEvent[],
	used: Set<MovementEvent>,
): MovementEvent | null {
	if (position !== 0) return null;
	const event = events.find(
		(candidate) =>
			candidate.kind === "earth" && candidate.segment === segment && !used.has(candidate),
	);
	if (event?.kind !== "earth") return null;
	used.add(event);
	player.credits += event.amount;
	return event;
}

/**
 * Special approaches start adjacent 160 ms hop lifts 128 ms apart. Each hop
 * keeps its full treatment, and the entry-gated effect starts only after the
 * final hop has landed. The complete special treatment stays within 3.2 seconds.
 */
export function specialTurnDuration(pathLength: number, kind: "warp" | "black-hole"): number {
	const hops = Math.max(1, pathLength);
	return (
		DICE_TUMBLE_MS +
		DICE_SETTLE_MS +
		(hops - 1) * SPECIAL_HOP_INTERVAL_MS +
		HOP_MS +
		(kind === "warp" ? WARP_MS : CAPTURE_MS)
	);
}

/** View-only timeline over an already-settled engine result. */
export class ChoreographyDirector {
	private readonly hooks: ChoreographyHooks;
	private runId = 0;
	private earthPulseId = 0;
	private flightId = 0;
	private active = false;
	private reducedMotion = false;
	private currentResult: RollResult | null = null;
	private readonly timers = new Set<ReturnType<typeof setTimeout>>();
	private readonly resolvers = new Set<() => void>();
	private readonly pulsedEarth = new Set<MovementEvent>();

	constructor(hooks: ChoreographyHooks) {
		this.hooks = hooks;
	}

	setReducedMotion(value: boolean): void {
		this.reducedMotion = value;
		if (!value) return;
		if (this.active && this.currentResult) {
			this.fastForward();
		} else if (this.timers.size > 0) {
			this.cancel();
		}
	}

	play(before: GameState, result: RollResult): void {
		const preserveAmbient = !this.active;
		if (this.active) {
			this.cancel();
		} else {
			this.runId += 1;
			this.currentResult = null;
			this.pulsedEarth.clear();
			this.hooks.onFlight(null);
		}
		const run = ++this.runId;
		this.active = true;
		this.currentResult = result;
		this.hooks.onDice(result.dice);
		this.hooks.onFlight(null);
		this.clearEffects(preserveAmbient);
		const prefersReducedMotion =
			typeof globalThis.matchMedia === "function" &&
			globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (this.reducedMotion || prefersReducedMotion) {
			this.hooks.onVisualState(structuredClone(result.state));
			this.hooks.onMotion("idle");
			this.active = false;
			this.currentResult = null;
			this.hooks.onSettled();
			return;
		}
		void this.run(before, result, run);
	}

	/** Settle the active result without discarding its dispatch log. */
	fastForward(): void {
		if (!this.active || !this.currentResult) {
			this.cancel();
			return;
		}
		const result = this.currentResult;
		this.runId += 1;
		this.earthPulseId += 1;
		this.active = false;
		this.currentResult = null;
		this.clearTimers();
		this.clearEffects();
		this.pulsedEarth.clear();
		this.hooks.onFlight(null);
		this.hooks.onVisualState(structuredClone(result.state));
		this.hooks.onMotion("idle");
		this.hooks.onSettled();
	}

	cancel(): void {
		const wasActive = this.active;
		this.runId += 1;
		this.earthPulseId += 1;
		this.active = false;
		this.currentResult = null;
		this.clearTimers();
		this.clearEffects();
		this.pulsedEarth.clear();
		this.hooks.onFlight(null);
		if (wasActive) this.hooks.onCancelled();
	}

	destroy(): void {
		this.cancel();
	}

	private clearTimers(): void {
		for (const timer of this.timers) clearTimeout(timer);
		this.timers.clear();
		for (const resolve of this.resolvers) resolve();
		this.resolvers.clear();
	}

	private clearEffects(preserveEarth = false): void {
		this.hooks.onEffect("none", null);
		this.hooks.onEffectTarget(false);
		if (!preserveEarth) this.hooks.onEarthPulse(false);
	}

	private wait(duration: number, run: number): Promise<void> {
		if (run !== this.runId || duration <= 0) return Promise.resolve();
		return new Promise((resolve) => {
			let finished = false;
			const finish = () => {
				if (finished) return;
				finished = true;
				this.resolvers.delete(finish);
				this.timers.delete(timer);
				resolve();
			};
			const timer = setTimeout(finish, duration);
			this.timers.add(timer);
			this.resolvers.add(finish);
		});
	}

	private pulseEarth(event: MovementEvent): void {
		if (event.kind !== "earth" || this.pulsedEarth.has(event)) return;
		this.pulsedEarth.add(event);
		const pulse = ++this.earthPulseId;
		this.hooks.onEarthPulse(true);
		const timer = setTimeout(() => {
			this.timers.delete(timer);
			if (pulse === this.earthPulseId) this.hooks.onEarthPulse(false);
		}, EARTH_PULSE_MS);
		this.timers.add(timer);
	}

	private frame(
		result: RollResult,
		kind: FlightFrame["kind"],
		points: readonly FlightPoint[],
		duration: number,
		hopOffsets?: readonly number[],
		hopDuration?: number,
	): FlightFrame {
		return {
			id: ++this.flightId,
			playerId: result.movement.playerId,
			kind,
			points,
			duration,
			...(hopOffsets ? { hopOffsets, hopDuration } : {}),
		};
	}

	private async run(before: GameState, result: RollResult, run: number): Promise<void> {
		try {
			this.hooks.onMotion("dice");
			await this.wait(DICE_TUMBLE_MS, run);
			if (run !== this.runId) return;
			this.hooks.onMotion("settle");
			await this.wait(DICE_SETTLE_MS, run);
			if (run !== this.runId) return;

			this.hooks.onMotion("flight");
			const current = structuredClone(before);
			const player = movingPlayer(current, result);
			applyInitialEvents(player, result.movement.events);
			this.hooks.onVisualState(structuredClone(current));

			const rollSegment = result.movement.segments.find((segment) => segment.kind === "roll");
			const warpSegment = result.movement.segments.find((segment) => segment.kind === "warp");
			const special = specialEffect(result);
			const usedEarth = new Set<MovementEvent>();

			if (rollSegment && special === "warp" && warpSegment) {
				await this.animateWarpTurn(
					current,
					player,
					rollSegment,
					warpSegment,
					result,
					usedEarth,
					run,
				);
				return;
			}
			if (rollSegment && special === "black-hole") {
				await this.animateCaptureTurn(current, player, rollSegment, result, usedEarth, run);
				return;
			}
			if (rollSegment) {
				await this.animatePositions(
					current,
					player,
					rollSegment,
					rollSegment.path,
					result,
					usedEarth,
					run,
				);
				if (run !== this.runId) return;
			}
			await this.finish(result, run);
		} catch {
			if (run === this.runId) this.cancel();
		}
	}

	private async animatePositions(
		current: GameState,
		player: Player,
		segment: MovementSegment,
		positions: readonly number[],
		result: RollResult,
		usedEarth: Set<MovementEvent>,
		run: number,
	): Promise<void> {
		let from = player.position;
		for (const position of positions) {
			player.position = position;
			const earthEvent = applyEarthAt(
				player,
				position,
				segment.kind,
				result.movement.events,
				usedEarth,
			);
			this.hooks.onFlight(
				this.frame(
					result,
					"hop",
					[
						{ position: from, at: 0 },
						{ position, at: HOP_MS },
					],
					HOP_MS,
				),
			);
			this.hooks.onVisualState(structuredClone(current));
			if (earthEvent) this.pulseEarth(earthEvent);
			await this.wait(HOP_MS, run);
			if (run !== this.runId) return;
			from = position;
		}
	}

	private async animateSpecialApproach(
		current: GameState,
		player: Player,
		segment: MovementSegment,
		result: RollResult,
		usedEarth: Set<MovementEvent>,
		run: number,
	): Promise<void> {
		const positions = segment.path;
		if (positions.length === 0) return;
		const hopOffsets = positions.map((_, index) => index * SPECIAL_HOP_INTERVAL_MS);
		const points: FlightPoint[] = [{ position: player.position, at: 0 }];
		positions.forEach((position, index) => {
			points.push({ position, at: (hopOffsets[index] ?? 0) + HOP_MS });
		});
		const duration = points[points.length - 1]?.at ?? HOP_MS;
		this.hooks.onFlight(this.frame(result, "hop", points, duration, hopOffsets, HOP_MS));

		for (const [index, position] of positions.entries()) {
			player.position = position;
			const earthEvent = applyEarthAt(
				player,
				position,
				segment.kind,
				result.movement.events,
				usedEarth,
			);
			this.hooks.onVisualState(structuredClone(current));
			if (earthEvent) this.pulseEarth(earthEvent);
			if (index < positions.length - 1) {
				await this.wait(SPECIAL_HOP_INTERVAL_MS, run);
				if (run !== this.runId) return;
			}
		}
		// The last lift finishes before the entry-gated special treatment starts.
		await this.wait(HOP_MS, run);
		if (run !== this.runId) return;
	}

	private async animateWarpTurn(
		current: GameState,
		player: Player,
		rollSegment: MovementSegment,
		warpSegment: MovementSegment,
		result: RollResult,
		usedEarth: Set<MovementEvent>,
		run: number,
	): Promise<void> {
		await this.animateSpecialApproach(current, player, rollSegment, result, usedEarth, run);
		if (run !== this.runId) return;

		const entry = rollSegment.to;
		const exit = warpSegment.to;
		const exitAt = WARP_MS - ARRIVAL_MS;
		this.hooks.onEffect("warp", entry, exit);
		this.hooks.onEffectTarget(false);
		const earthIndex = warpSegment.path.indexOf(0);
		const earthAt = earthIndex >= 0 ? ((earthIndex + 1) / warpSegment.path.length) * exitAt : null;
		const points: FlightPoint[] = [{ position: entry, at: 0 }];
		if (earthAt !== null) points.push({ position: 0, at: earthAt });
		points.push({ position: exit, at: exitAt });
		this.hooks.onFlight(this.frame(result, "warp", points, exitAt));

		let elapsed = 0;
		if (earthAt !== null) {
			await this.wait(earthAt, run);
			if (run !== this.runId) return;
			player.position = 0;
			const earthEvent = applyEarthAt(player, 0, "warp", result.movement.events, usedEarth);
			this.hooks.onVisualState(structuredClone(current));
			if (earthEvent) this.pulseEarth(earthEvent);
			elapsed = earthAt;
		}
		await this.wait(exitAt - elapsed, run);
		if (run !== this.runId) return;
		player.position = exit;
		const exitEarth = applyEarthAt(player, exit, "warp", result.movement.events, usedEarth);
		this.hooks.onVisualState(structuredClone(current));
		if (exitEarth) this.pulseEarth(exitEarth);
		this.hooks.onFlight(null);
		this.hooks.onEffectTarget(true);
		this.hooks.onMotion("arrival");
		await this.wait(ARRIVAL_MS, run);
		if (run !== this.runId) return;
		this.completeSpecial(result, run);
	}

	private async animateCaptureTurn(
		current: GameState,
		player: Player,
		rollSegment: MovementSegment,
		result: RollResult,
		usedEarth: Set<MovementEvent>,
		run: number,
	): Promise<void> {
		await this.animateSpecialApproach(current, player, rollSegment, result, usedEarth, run);
		if (run !== this.runId) return;

		const entry = rollSegment.to;
		const captureTravel = CAPTURE_MS - ARRIVAL_MS;
		this.hooks.onEffect("black-hole", entry, entry);
		this.hooks.onEffectTarget(false);
		this.hooks.onFlight(
			this.frame(
				result,
				"capture",
				[
					{ position: entry, at: 0 },
					{ position: entry, at: captureTravel },
				],
				captureTravel,
			),
		);
		await this.wait(captureTravel, run);
		if (run !== this.runId) return;
		player.status = { kind: "black-hole", turns: 0 };
		this.hooks.onVisualState(structuredClone(current));
		this.hooks.onFlight(null);
		this.hooks.onMotion("arrival");
		await this.wait(ARRIVAL_MS, run);
		if (run !== this.runId) return;
		this.completeSpecial(result, run);
	}

	private completeSpecial(result: RollResult, run: number): void {
		if (run !== this.runId) return;
		this.hooks.onVisualState(structuredClone(result.state));
		this.hooks.onFlight(null);
		this.hooks.onEffect("none", null);
		this.hooks.onEffectTarget(false);
		this.hooks.onMotion("idle");
		this.active = false;
		this.currentResult = null;
		this.hooks.onSettled();
	}

	private async finish(result: RollResult, run: number): Promise<void> {
		this.hooks.onVisualState(structuredClone(result.state));
		this.hooks.onFlight(null);
		this.hooks.onMotion("arrival");
		await this.wait(ARRIVAL_MS, run);
		if (run !== this.runId) return;
		this.hooks.onMotion("idle");
		this.active = false;
		this.currentResult = null;
		this.hooks.onSettled();
	}
}
