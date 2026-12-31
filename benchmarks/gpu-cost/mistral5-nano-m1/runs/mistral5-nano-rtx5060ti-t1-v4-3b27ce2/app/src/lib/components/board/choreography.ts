import type { RollResult } from "$lib/engine/types";

export interface FlightState {
	playerId: number;
	from: number;
	to: number;
}

export type SpecialFx =
	| {
			kind: "warp";
			from: 7 | 21;
			to: 7 | 21;
			chargeMs: number;
			durationMs: number;
	  }
	| { kind: "black-hole"; index: 14; chargeMs: number; durationMs: number }
	| null;

export interface ChoreographyCallbacks {
	onHop: (flight: FlightState) => void;
	onFlightEnd: () => void;
	onStep: (playerId: number, position: number) => void;
	onFx: (fx: SpecialFx) => void;
	onEarthFx: (active: boolean) => void;
	onDiceLocked: () => void;
	onSettled: () => void;
}

const DICE_TUMBLE_MS = 650;
const SETTLE_MS = 180;
const DICE_SEQUENCE_MS = DICE_TUMBLE_MS + SETTLE_MS;
const HOP_MS = 160;
const ARRIVAL_MS = 180;
const WARP_MS = 750;
const CAPTURE_MS = 700;
const EARTH_FX_MS = 650;
// Leave 50ms for click dispatch and browser frame scheduling under the 3200ms ceiling.
const MAX_TURN_MS = 3150;

/**
 * One bounded timeline owns every visual callback. A special effect can charge
 * during the final hops, but its actor hands off at the entry tile and the turn
 * settles only after the destination and arrival hold have finished.
 */
export class Choreography {
	private activeCancel: (() => void) | null = null;

	play(
		result: RollResult,
		callbacks: ChoreographyCallbacks,
		reducedMotion: boolean,
	): Promise<void> {
		this.cancel();
		callbacks.onFx(null);
		callbacks.onEarthFx(false);
		if (reducedMotion) {
			callbacks.onDiceLocked();
			callbacks.onFlightEnd();
			const player = result.state.players[result.state.currentPlayerIndex];
			if (player) callbacks.onStep(player.id, result.to);
			callbacks.onSettled();
			return Promise.resolve();
		}

		return new Promise((resolve) => {
			let running = true;
			let fxActive = false;
			let earthActive = false;
			const timers: ReturnType<typeof setTimeout>[] = [];
			const clearFx = (): void => {
				if (!fxActive) return;
				fxActive = false;
				callbacks.onFx(null);
			};
			const clearEarth = (): void => {
				if (!earthActive) return;
				earthActive = false;
				callbacks.onEarthFx(false);
			};
			const cancel = (): void => {
				if (!running) return;
				running = false;
				for (const timer of timers) clearTimeout(timer);
				if (this.activeCancel === cancel) this.activeCancel = null;
				callbacks.onFlightEnd();
				clearFx();
				clearEarth();
				resolve();
			};
			this.activeCancel = cancel;
			const finish = (): void => {
				if (!running) return;
				running = false;
				for (const timer of timers) clearTimeout(timer);
				if (this.activeCancel === cancel) this.activeCancel = null;
				callbacks.onFlightEnd();
				clearFx();
				clearEarth();
				callbacks.onSettled();
				resolve();
			};
			const schedule = (delay: number, callback: () => void): void => {
				const timer = setTimeout(
					() => {
						if (running) callback();
					},
					Math.max(0, delay),
				);
				timers.push(timer);
			};

			const player = result.state.players[result.state.currentPlayerIndex];
			if (!player) {
				callbacks.onDiceLocked();
				finish();
				return;
			}

			const warpIndex = result.path.findIndex((step) => step.leg === "warp");
			const normalPath = warpIndex >= 0 ? result.path.slice(0, warpIndex) : result.path;
			const warpPath = warpIndex >= 0 ? result.path.slice(warpIndex) : [];
			const warp = result.events.find((event) => event.type === "warp");
			const blackHole = result.events.find((event) => event.type === "black-hole");
			const entryTime = DICE_SEQUENCE_MS + normalPath.length * HOP_MS;
			const earthPassTimes: number[] = [];
			let specialStart = entryTime;
			let specialDuration = 0;
			let chargeMs = 0;
			let baseEnd = normalPath.length > 0 ? entryTime + ARRIVAL_MS : DICE_SEQUENCE_MS;

			if (warp?.type === "warp") {
				specialDuration = WARP_MS;
				specialStart = Math.min(entryTime, MAX_TURN_MS - ARRIVAL_MS - specialDuration);
				chargeMs = Math.max(0, entryTime - specialStart);
				baseEnd = specialStart + specialDuration + ARRIVAL_MS;
			} else if (blackHole?.type === "black-hole") {
				specialDuration = CAPTURE_MS;
				specialStart = Math.min(entryTime, MAX_TURN_MS - ARRIVAL_MS - specialDuration);
				chargeMs = Math.max(0, entryTime - specialStart);
				baseEnd = specialStart + specialDuration + ARRIVAL_MS;
			}

			schedule(DICE_SEQUENCE_MS, callbacks.onDiceLocked);
			for (const [index, step] of normalPath.entries()) {
				const hopStart = DICE_SEQUENCE_MS + index * HOP_MS;
				const stepTime = hopStart + HOP_MS;
				const hopFrom = normalPath[index - 1]?.index ?? result.from;
				schedule(hopStart, () =>
					callbacks.onHop({ playerId: player.id, from: hopFrom, to: step.index }),
				);
				schedule(stepTime, () => {
					callbacks.onStep(player.id, step.index);
					callbacks.onFlightEnd();
				});
				if (step.earthGrant) earthPassTimes.push(stepTime);
			}

			if (warp?.type === "warp") {
				schedule(specialStart, () => {
					fxActive = true;
					callbacks.onFx({
						kind: "warp",
						from: warp.from,
						to: warp.to,
						chargeMs,
						durationMs: specialDuration,
					});
				});
				schedule(specialStart + specialDuration, () => {
					if (result.to !== normalPath[normalPath.length - 1]?.index) {
						callbacks.onStep(player.id, result.to);
					}
					callbacks.onFlightEnd();
				});
				const travelMs = specialDuration - chargeMs;
				for (const [index, step] of warpPath.entries()) {
					if (step.earthGrant) {
						earthPassTimes.push(
							specialStart + chargeMs + ((index + 1) / warpPath.length) * travelMs,
						);
					}
				}
			} else if (blackHole?.type === "black-hole") {
				schedule(specialStart, () => {
					fxActive = true;
					callbacks.onFx({
						kind: "black-hole",
						index: 14,
						chargeMs,
						durationMs: specialDuration,
					});
				});
				schedule(specialStart + specialDuration, callbacks.onFlightEnd);
			}

			const finalEnd = Math.min(
				MAX_TURN_MS,
				Math.max(baseEnd, ...earthPassTimes.map((time) => time + EARTH_FX_MS)),
			);
			for (const time of earthPassTimes) {
				// A late pass starts its badge during the approach rather than
				// leaving an unbounded ambient tail past the turn ceiling.
				const start = Math.min(time, finalEnd - EARTH_FX_MS);
				schedule(start, () => {
					earthActive = true;
					callbacks.onEarthFx(true);
				});
				schedule(start + EARTH_FX_MS, () => {
					earthActive = false;
					callbacks.onEarthFx(false);
				});
			}
			schedule(finalEnd, finish);
		});
	}

	cancel(): void {
		this.activeCancel?.();
	}
}
