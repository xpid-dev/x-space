import { browser } from "$app/environment";
import type { Dice, GameState, RollResult } from "$lib/engine/types";

export const DICE_TUMBLE_MS = 650;
export const DICE_SETTLE_MS = 180;
export const HOP_MS = 160;
export const ARRIVAL_MS = 180;
export const WARP_MS = 750;
export const CAPTURE_MS = 750;
export const EARTH_FLYBY_MS = 700;

type ChoreographyPhase = "idle" | "dice" | "flight" | "special" | "arrival";
export type FlightKind = "hop" | "warp" | "capture";
export type DicePhase = "tumble" | "settled";

export interface SpecialEffect {
	kind: "warp" | "capture";
	from: number;
	to: number;
	passesEarth: boolean;
}

/** View-only motion state. Canonical game state never waits for these timers. */
export class ChoreographyStore {
	positions = $state<Record<number, number>>({});
	settled = $state<Record<number, boolean>>({});
	dice = $state<Dice | null>(null);
	tumbling = $state(false);
	phase = $state<ChoreographyPhase>("idle");
	activePlayerId = $state<number | null>(null);
	flightPlayer = $state<number | null>(null);
	flightPosition = $state<number | null>(null);
	flightKind = $state<FlightKind>("hop");
	flightStep = $state(0);
	flightAnimationId = $state(0);
	flightDuration = $state(HOP_MS);
	flightTransitionDuration = $state(HOP_MS);
	special = $state<SpecialEffect | null>(null);
	warpExit = $state(false);
	earthPulse = $state(false);
	arrivalPulse = $state<number | null>(null);

	#generation = 0;
	#timers: ReturnType<typeof setTimeout>[] = [];

	get busy(): boolean {
		return this.phase !== "idle";
	}

	sync(state: GameState): void {
		this.cancel();
		const positions: Record<number, number> = {};
		const settled: Record<number, boolean> = {};
		for (const player of state.players) {
			positions[player.id] = player.position;
			settled[player.id] = true;
		}
		this.positions = positions;
		this.settled = settled;
	}

	reset(): void {
		this.cancel();
		this.positions = {};
		this.settled = {};
	}

	cancel(): void {
		this.#generation += 1;
		this.#clearTimers();
		this.dice = null;
		this.tumbling = false;
		this.phase = "idle";
		this.activePlayerId = null;
		this.flightPlayer = null;
		this.flightPosition = null;
		this.flightKind = "hop";
		this.flightStep = 0;
		this.flightDuration = HOP_MS;
		this.flightTransitionDuration = HOP_MS;
		this.special = null;
		this.warpExit = false;
		this.earthPulse = false;
		this.arrivalPulse = null;
	}

	play(result: RollResult, dicePhase: DicePhase = "tumble"): void {
		const player = result.state.players[result.state.currentPlayerIndex];
		if (!player) return;
		const generation = ++this.#generation;
		this.#clearTimers();
		this.dice = result.dice;
		this.tumbling = dicePhase === "tumble";
		this.phase = this.tumbling ? "dice" : "flight";
		this.activePlayerId = player.id;
		this.settled[player.id] = false;
		this.arrivalPulse = null;
		this.special = null;
		this.warpExit = false;
		this.earthPulse = false;
		this.flightKind = "hop";
		this.flightDuration = HOP_MS;
		this.flightTransitionDuration = HOP_MS;
		this.flightStep = 0;
		this.flightAnimationId += 1;
		const start = this.positions[player.id] ?? player.position;
		this.positions[player.id] = start;
		this.flightPlayer = result.path.length > 0 ? player.id : null;
		this.flightPosition = result.path.length > 0 ? start : null;

		if (this.#reducedMotion()) {
			this.#finishInstant(result, player.id);
			return;
		}
		if (dicePhase === "settled") {
			if (result.path.length === 0) {
				this.#finish(generation, result, player.id);
			} else {
				this.#beginHops(generation, result, player.id);
			}
			return;
		}

		this.#schedule(DICE_TUMBLE_MS, () => {
			if (!this.#isCurrent(generation)) return;
			this.tumbling = false;
			if (result.path.length === 0) {
				this.#schedule(DICE_SETTLE_MS, () => {
					if (!this.#isCurrent(generation)) return;
					this.phase = "arrival";
					this.arrivalPulse = player.id;
					this.#schedule(ARRIVAL_MS, () => this.#finish(generation, result, player.id));
				});
			} else {
				// The cube's 180ms landing transition overlaps the first hop. This
				// keeps the longest special-space turns inside the 3.2s ceiling.
				this.phase = "flight";
				this.#beginHops(generation, result, player.id);
			}
		});
	}

	#beginHops(generation: number, result: RollResult, playerId: number): void {
		let special: SpecialEffect | null = null;
		for (const event of result.events) {
			if (event.type === "warp") {
				special = {
					kind: "warp",
					from: event.from,
					to: event.to,
					passesEarth: event.passesEarth,
				};
			} else if (event.type === "trap") {
				special = { kind: "capture", from: 14, to: 14, passesEarth: false };
			}
		}
		this.#hop(generation, result, playerId, 0, special);
	}

	#hop(
		generation: number,
		result: RollResult,
		playerId: number,
		index: number,
		special: SpecialEffect | null,
	): void {
		if (!this.#isMovementCurrent(generation)) return;
		if (index >= result.path.length) {
			this.#completeMovement(generation, result, playerId);
			return;
		}
		const position = result.path[index];
		if (position === undefined) return;
		const isEntry = index === result.path.length - 1;

		this.flightTransitionDuration = HOP_MS;
		this.flightPosition = position;
		this.positions[playerId] = position;
		if (this.flightKind === "hop") {
			this.flightStep += 1;
			this.flightAnimationId += 1;
		}
		if (position === 0) this.#pulseEarth(generation);

		// Special effects begin on the entry tile, never during an earlier hop.
		// The final hop and the special sequence share their first beat.
		if (isEntry && special?.kind === "capture") {
			this.#startCapture(generation, result, playerId, special);
			return;
		}
		if (isEntry && special?.kind === "warp") {
			this.#startWarp(generation, result, playerId, special);
			return;
		}
		this.#schedule(HOP_MS, () => this.#hop(generation, result, playerId, index + 1, special));
	}

	#startCapture(
		generation: number,
		result: RollResult,
		playerId: number,
		special: SpecialEffect,
	): void {
		this.special = special;
		this.phase = "special";
		this.flightKind = "capture";
		this.flightDuration = CAPTURE_MS;
		this.flightTransitionDuration = HOP_MS;
		this.flightAnimationId += 1;
		this.#schedule(CAPTURE_MS - ARRIVAL_MS, () => {
			if (!this.#isMovementCurrent(generation)) return;
			this.arrivalPulse = playerId;
		});
		this.#schedule(CAPTURE_MS, () => this.#finish(generation, result, playerId));
	}

	#startWarp(
		generation: number,
		result: RollResult,
		playerId: number,
		special: SpecialEffect,
	): void {
		this.special = special;
		this.phase = "special";
		this.warpExit = false;
		if (special.passesEarth) this.#pulseEarth(generation);
		const vectorDuration = WARP_MS - HOP_MS - ARRIVAL_MS;
		this.#schedule(HOP_MS, () => {
			if (!this.#isMovementCurrent(generation)) return;
			this.flightKind = "warp";
			this.flightDuration = vectorDuration;
			this.flightTransitionDuration = vectorDuration;
			this.flightPosition = special.to;
			this.positions[playerId] = special.to;
			this.flightStep += 1;
			this.flightAnimationId += 1;
			this.#schedule(vectorDuration, () => {
				if (!this.#isMovementCurrent(generation)) return;
				this.warpExit = true;
				this.phase = "arrival";
				this.arrivalPulse = playerId;
				this.#schedule(ARRIVAL_MS, () => this.#finish(generation, result, playerId));
			});
		});
	}

	#pulseEarth(generation: number): void {
		if (this.earthPulse) return;
		this.earthPulse = true;
		this.#schedule(EARTH_FLYBY_MS, () => {
			if (this.#isCurrent(generation)) this.earthPulse = false;
		});
	}

	#completeMovement(generation: number, result: RollResult, playerId: number): void {
		if (!this.#isMovementCurrent(generation)) return;
		this.phase = "arrival";
		this.arrivalPulse = playerId;
		this.#schedule(ARRIVAL_MS, () => this.#finish(generation, result, playerId));
	}

	#finish(generation: number, result: RollResult, playerId: number): void {
		if (!this.#isCurrent(generation)) return;
		const player = result.state.players.find((candidate) => candidate.id === playerId);
		if (!player) return;
		this.positions[playerId] = player.position;
		this.settled[playerId] = true;
		this.flightPlayer = null;
		this.flightPosition = null;
		this.flightKind = "hop";
		this.flightDuration = HOP_MS;
		this.flightTransitionDuration = HOP_MS;
		this.special = null;
		this.warpExit = false;
		this.tumbling = false;
		this.phase = "idle";
		this.activePlayerId = null;
		this.arrivalPulse = null;
	}

	#finishInstant(result: RollResult, playerId: number): void {
		const player = result.state.players.find((candidate) => candidate.id === playerId);
		if (player) this.positions[playerId] = player.position;
		this.settled[playerId] = true;
		this.tumbling = false;
		this.flightPlayer = null;
		this.flightPosition = null;
		this.flightKind = "hop";
		this.flightDuration = HOP_MS;
		this.flightTransitionDuration = HOP_MS;
		this.special = null;
		this.warpExit = false;
		this.phase = "idle";
		this.activePlayerId = null;
		this.arrivalPulse = null;
		this.earthPulse = false;
	}

	#reducedMotion(): boolean {
		return browser && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}

	#isCurrent(generation: number): boolean {
		return generation === this.#generation;
	}

	#isMovementCurrent(generation: number): boolean {
		return this.#isCurrent(generation) && this.phase !== "idle";
	}

	#schedule(delay: number, callback: () => void): void {
		const timer = setTimeout(() => {
			this.#timers = this.#timers.filter((candidate) => candidate !== timer);
			callback();
		}, delay);
		this.#timers.push(timer);
	}

	#clearTimers(): void {
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers = [];
	}
}

export const choreography = new ChoreographyStore();
