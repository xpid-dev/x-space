import { getSpace } from "$lib/engine/board";
import {
	endTurn as advanceTurn,
	BLACK_HOLE_FUEL_COST,
	createGame,
	EARTH_GRANT,
	payBlackHoleFuel as payFuelEngine,
	rollDiceAndMove,
	STARTING_CREDITS,
} from "$lib/engine/game";
import type {
	BlackHoleStatus,
	DicePair,
	GameState,
	MoveRecord,
	Player,
	PlayerCount,
} from "$lib/engine/types";
import {
	MOTION_TIMING,
	type SpecialMotion,
	specialDurationMs,
	warpFlightPath,
} from "./choreography";

export type Screen = "setup" | "board";
export type MotionPhase =
	| "dice"
	| "settle"
	| "fly"
	| "portal"
	| "accretion"
	| "warp"
	| "capture"
	| "earth"
	| "arrival"
	| "exit"
	| "done";
export type MotionFx = "none" | "earth" | "warp" | "capture";

export interface FlightRecord {
	from: number;
	to: number;
	path: readonly number[];
	kind: "hop" | "warp" | "capture";
	durationMs: number;
}

export interface MotionState {
	playerId: number;
	dice: DicePair;
	phase: MotionPhase;
	fx: MotionFx;
	step: number;
	earthPulse: boolean;
	captured: boolean;
	fxPosition?: number;
	flight: FlightRecord | null;
}

export interface MotionEvent {
	phase: MotionPhase;
	fx: MotionFx;
	position?: number;
	step?: number;
	from?: number;
	to?: number;
	flightKind?: FlightRecord["kind"];
	earthPulse?: boolean;
	captured?: boolean;
	at: number;
}

export interface E2EScenario {
	position: number;
	credits?: number;
	blackHole?: "free" | "trapped";
	failedRolls?: number;
}

export interface E2ESnapshot {
	screen: Screen;
	currentPlayerIndex: number;
	phase: GameState["phase"];
	players: readonly Player[];
	displayPositions: Record<number, number>;
	busy: boolean;
	motion: MotionState | null;
}

export interface E2EHook {
	roll: (dice: readonly [number, number]) => void;
	scenario: (scenario: E2EScenario) => void;
	snapshot: () => E2ESnapshot;
	motionEvents: () => readonly MotionEvent[];
}

declare global {
	interface Window {
		__spaceMonopolyE2E?: E2EHook;
	}
}

const DEFAULT_DICE: DicePair = [1, 1];
const DICE_TUMBLE_MS = MOTION_TIMING.dice;
const DICE_SETTLE_MS = MOTION_TIMING.settle;
const HOP_MS = MOTION_TIMING.hop;
const ARRIVAL_MS = MOTION_TIMING.arrival;

function positionsFor(state: GameState): Record<number, number> {
	const positions: Record<number, number> = {};
	for (const player of state.players) positions[player.id] = player.position;
	return positions;
}

class GameStore {
	screen = $state<Screen>("setup");
	playerCount = $state<PlayerCount>(2);
	game = $state<GameState>(createGame(2));
	displayPositions = $state<Record<number, number>>(positionsFor(createGame(2)));
	motion = $state<MotionState | null>(null);
	move = $state<MoveRecord | null>(null);
	motionEvents = $state<MotionEvent[]>([]);
	log = $state<string[]>([]);
	busy = $state(false);
	reducedMotion = $state(false);
	earthFx = $state<number | null>(null);

	#generation = 0;
	#earthFxId = 0;
	#earthTimer: ReturnType<typeof setTimeout> | null = null;
	#timers = new Map<ReturnType<typeof setTimeout>, () => void>();

	get currentPlayer(): Player {
		const player = this.game.players[this.game.currentPlayerIndex];
		if (!player) throw new Error("The active player index is invalid.");
		return player;
	}

	get dice(): DicePair {
		return this.move?.dice ?? DEFAULT_DICE;
	}

	get trapped(): boolean {
		return this.currentPlayer.blackHole.status === "trapped";
	}

	occupants(position: number): readonly Player[] {
		return this.game.players.filter((player) => this.displayPositions[player.id] === position);
	}

	setReducedMotion(value: boolean): void {
		this.reducedMotion = value;
		if (value) this.#cancel();
		if (value && this.busy && this.move) {
			this.displayPositions = {
				...this.displayPositions,
				[this.move.playerId]: this.move.finalPosition,
			};
			this.motion = null;
			this.busy = false;
			this.addMoveLog(this.move);
		}
	}

	launch(playerCount: PlayerCount): void {
		this.#cancel();
		this.playerCount = playerCount;
		this.game = createGame(playerCount);
		this.displayPositions = positionsFor(this.game);
		this.motion = null;
		this.move = null;
		this.motionEvents = [];
		this.log = ["Mission launch — all fleets docked at Earth."];
		this.busy = false;
		this.screen = "board";
		this.installE2EHook();
	}

	reset(): void {
		this.#cancel();
		this.screen = "setup";
		this.game = createGame(this.playerCount);
		this.displayPositions = positionsFor(this.game);
		this.motion = null;
		this.move = null;
		this.motionEvents = [];
		this.log = [];
		this.busy = false;
		this.clearE2EHook();
	}

	destroy(): void {
		this.#cancel();
		this.displayPositions = positionsFor(this.game);
		this.motion = null;
		this.move = null;
		this.motionEvents = [];
		this.busy = false;
		this.clearE2EHook();
	}

	async roll(dice?: readonly number[]): Promise<void> {
		if (this.busy || this.game.phase !== "ready") return;
		const previousPositions = { ...this.displayPositions };
		const result = dice ? rollDiceAndMove(this.game, () => dice) : rollDiceAndMove(this.game);
		const startPosition = previousPositions[result.move.playerId];
		if (startPosition === undefined) throw new Error("The active ship has no display position.");
		const generation = ++this.#generation;
		this.game = result.state;
		this.move = result.move;
		this.displayPositions = previousPositions;
		this.motionEvents = [];
		this.busy = true;
		this.motion = {
			playerId: result.move.playerId,
			dice: result.move.dice,
			phase: "dice",
			fx: "none",
			step: 0,
			earthPulse: this.earthFx !== null,
			captured: false,
			flight: null,
		};
		this.updateMotion("dice", startPosition, 0);

		if (this.reducedMotion) {
			this.clearEarthFx();
			this.displayPositions = {
				...previousPositions,
				[result.move.playerId]: result.move.finalPosition,
			};
			this.motion = null;
			this.busy = false;
			this.updateMotion("done", result.move.finalPosition, result.move.path.length);
			this.addMoveLog(result.move);
			return;
		}

		try {
			await this.playMotion(result.move, generation, startPosition);
			if (generation !== this.#generation) return;
			this.displayPositions = {
				...this.displayPositions,
				[result.move.playerId]: result.move.finalPosition,
			};
			this.addMoveLog(result.move);
		} catch {
			if (generation === this.#generation) {
				this.displayPositions = {
					...this.displayPositions,
					[result.move.playerId]: result.move.finalPosition,
				};
				this.log = ["Motion interrupted — command state restored.", ...this.log].slice(0, 6);
			}
		} finally {
			if (generation === this.#generation) {
				this.motion = null;
				this.busy = false;
				this.updateMotion("done", result.move.finalPosition, result.move.path.length);
			}
		}
	}

	payFuel(): void {
		if (this.busy) return;
		this.game = payFuelEngine(this.game);
		this.move = null;
		this.log = [
			`${this.currentPlayer.callsign} burned ${BLACK_HOLE_FUEL_COST} CR escape fuel.`,
			...this.log,
		].slice(0, 6);
	}

	endTurn(): void {
		if (this.busy) return;
		this.game = advanceTurn(this.game);
		this.move = null;
		this.log = [`${this.currentPlayer.callsign} has command.`, ...this.log].slice(0, 6);
	}

	private async playMotion(
		move: MoveRecord,
		generation: number,
		startPosition: number,
	): Promise<void> {
		await this.wait(DICE_TUMBLE_MS, generation);
		if (generation !== this.#generation) return;
		this.updateMotion("settle", startPosition, 0);
		await this.wait(DICE_SETTLE_MS, generation);
		if (generation !== this.#generation) return;

		const special: SpecialMotion | null = move.warp
			? "warp"
			: move.captured || move.blackHoleFailed
				? "capture"
				: null;

		for (let index = 0; index < move.path.length; index += 1) {
			const position = move.path[index];
			if (position === undefined) continue;
			const from = this.displayPositions[move.playerId] ?? startPosition;
			this.setFlight({
				from,
				to: position,
				path: [from, position],
				kind: "hop",
				durationMs: HOP_MS,
			});
			this.updateMotion("fly", position, index);
			await this.wait(HOP_MS, generation);
			if (generation !== this.#generation) return;
			this.displayPositions = { ...this.displayPositions, [move.playerId]: position };
			if (position === 0 && this.motion) {
				this.startEarthFx();
				this.updateMotion("earth", 0, index);
			}
		}

		if (special) {
			const step = Math.max(0, move.path.length - 1);
			this.beginSpecialApproach(move, special, step);
			await this.wait(ARRIVAL_MS, generation);
			if (generation !== this.#generation) return;
			const actionMs = specialDurationMs(special);
			this.beginSpecialArrival(move, special, step, actionMs);
			if (special === "warp") {
				await this.playWarp(move, actionMs, generation);
			} else {
				await this.wait(actionMs, generation);
			}
			if (generation !== this.#generation) return;
			this.displayPositions = {
				...this.displayPositions,
				[move.playerId]: move.finalPosition,
			};
			this.setFlight(null);
			if (this.motion) this.motion = { ...this.motion, fxPosition: move.finalPosition };
			this.updateMotion("arrival", move.finalPosition, step);
			return;
		}

		this.setFlight(null);
		this.updateMotion("arrival", move.finalPosition, Math.max(0, move.path.length - 1));
		await this.wait(ARRIVAL_MS, generation);
	}

	private setFlight(flight: FlightRecord | null): void {
		if (this.motion) this.motion = { ...this.motion, flight };
	}

	private beginSpecialApproach(move: MoveRecord, special: SpecialMotion, step: number): void {
		const target = move.warp?.from ?? move.finalPosition;
		if (this.motion) {
			this.motion = {
				...this.motion,
				fx: special,
				fxPosition: target,
				captured: false,
				flight: null,
			};
		}
		this.updateMotion(special === "warp" ? "portal" : "accretion", target, step);
	}

	private beginSpecialArrival(
		move: MoveRecord,
		special: SpecialMotion,
		step: number,
		durationMs: number,
	): void {
		const target = move.warp?.from ?? move.finalPosition;
		const flight: FlightRecord = move.warp
			? {
					from: target,
					to: move.finalPosition,
					path: warpFlightPath(move),
					kind: "warp",
					durationMs,
				}
			: { from: target, to: target, path: [target], kind: "capture", durationMs };
		if (this.motion) {
			this.motion = {
				...this.motion,
				fx: special,
				fxPosition: target,
				captured: special === "capture",
				flight,
			};
		}
		this.updateMotion(special, target, step);
	}

	private async playWarp(move: MoveRecord, durationMs: number, generation: number): Promise<void> {
		const path = warpFlightPath(move);
		const earthStep = path.indexOf(0);
		const exitAt = Math.max(0, durationMs - ARRIVAL_MS);
		const beats: Array<{ at: number; kind: "earth" | "exit" }> = [{ at: exitAt, kind: "exit" }];
		if (earthStep > 0 && path.length > 1) {
			beats.push({
				at: Math.round((earthStep / (path.length - 1)) * durationMs),
				kind: "earth",
			});
		}
		beats.sort((a, b) => a.at - b.at || (a.kind === "earth" ? -1 : 1));
		let elapsed = 0;
		for (const beat of beats) {
			await this.wait(Math.max(0, beat.at - elapsed), generation);
			if (generation !== this.#generation) return;
			elapsed = beat.at;
			if (beat.kind === "earth") {
				this.startEarthFx();
				this.updateMotion("earth", 0, earthStep);
			} else {
				if (this.motion) this.motion = { ...this.motion, fxPosition: move.finalPosition };
				this.updateMotion("exit", move.finalPosition, move.path.length);
			}
		}
		await this.wait(Math.max(0, durationMs - elapsed), generation);
	}

	private updateMotion(phase: MotionPhase, position?: number, step?: number): void {
		const earthPulse = this.earthFx !== null;
		if (this.motion && this.motion.earthPulse !== earthPulse) {
			this.motion = { ...this.motion, earthPulse };
		}
		const fx = this.motion?.fx ?? "none";
		const flight = this.motion?.flight;
		const captured = this.motion?.captured ?? false;
		if (this.motion) {
			this.motion = {
				...this.motion,
				phase,
				...(step === undefined ? {} : { step }),
			};
		}
		this.motionEvents = [
			...this.motionEvents,
			{
				phase,
				fx,
				at: Date.now(),
				...(position === undefined ? {} : { position }),
				...(step === undefined ? {} : { step }),
				...(flight ? { from: flight.from, to: flight.to, flightKind: flight.kind } : {}),
				...(earthPulse ? { earthPulse: true } : {}),
				...(captured ? { captured: true } : {}),
			},
		];
	}

	private wait(ms: number, generation: number): Promise<void> {
		if (ms <= 0 || generation !== this.#generation) return Promise.resolve();
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.#timers.delete(timer);
				resolve();
			}, ms);
			this.#timers.set(timer, resolve);
		});
	}

	private startEarthFx(): void {
		if (this.reducedMotion) return;
		const id = ++this.#earthFxId;
		if (this.#earthTimer) clearTimeout(this.#earthTimer);
		this.earthFx = id;
		this.#earthTimer = setTimeout(() => {
			if (this.#earthFxId !== id) return;
			this.#earthTimer = null;
			this.earthFx = null;
			if (this.motion) this.motion = { ...this.motion, earthPulse: false };
		}, MOTION_TIMING.earth);
	}

	private clearEarthFx(): void {
		this.#earthFxId += 1;
		if (this.#earthTimer) clearTimeout(this.#earthTimer);
		this.#earthTimer = null;
		this.earthFx = null;
		if (this.motion) this.motion = { ...this.motion, earthPulse: false };
	}

	#cancel(): void {
		this.#generation += 1;
		this.clearEarthFx();
		for (const [timer, resolve] of this.#timers) {
			clearTimeout(timer);
			resolve();
		}
		this.#timers.clear();
	}

	private addMoveLog(move: MoveRecord): void {
		const player = this.game.players.find((candidate) => candidate.id === move.playerId);
		const callsign = player?.callsign ?? `PLAYER ${move.playerId + 1}`;
		let message = `${callsign} rolled ${move.total} → Sector ${String(move.finalPosition).padStart(2, "0")}.`;
		if (move.blackHoleFailed) {
			message = `${callsign}: Event Horizon lock — roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR fuel.`;
			if (move.fuelSpent > 0) message += ` Auto-burn ${move.fuelSpent} CR complete.`;
		} else if (move.warp) {
			const portal = move.warp.from === 7 ? "Alpha" : "Beta";
			message = `${callsign} warped via Wormhole ${portal} → Sector ${String(move.finalPosition).padStart(2, "0")}.`;
		} else if (move.captured) {
			message = `${callsign}: Event Horizon lock — roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR fuel.`;
		} else if (move.earthGrants > 0) {
			message = `${callsign} Earth Flyby: +${move.earthGrants * EARTH_GRANT} CR Mission Grant.`;
		}
		this.log = [message, ...this.log].slice(0, 6);
	}

	private installE2EHook(): void {
		if (typeof window === "undefined") return;
		if (new URLSearchParams(window.location.search).get("e2e") !== "1") return;
		window.__spaceMonopolyE2E = {
			roll: (dice) => {
				void this.roll(dice);
			},
			scenario: (scenario) => this.loadScenario(scenario),
			snapshot: () => ({
				screen: this.screen,
				currentPlayerIndex: this.game.currentPlayerIndex,
				phase: this.game.phase,
				players: this.game.players.map((player) => ({
					...player,
					blackHole: { ...player.blackHole },
				})),
				displayPositions: { ...this.displayPositions },
				busy: this.busy,
				motion: this.motion ? { ...this.motion } : null,
			}),
			motionEvents: () => this.motionEvents.map((event) => ({ ...event })),
		};
	}

	private loadScenario(scenario: E2EScenario): void {
		if (this.screen !== "board") throw new Error("Launch a mission before loading a scenario.");
		getSpace(scenario.position);
		if (
			scenario.credits !== undefined &&
			(!Number.isInteger(scenario.credits) || scenario.credits < 0)
		) {
			throw new Error("Scenario credits must be a non-negative integer.");
		}
		const failedRolls = scenario.failedRolls ?? 0;
		if (!Number.isInteger(failedRolls) || failedRolls < 0) {
			throw new Error("Scenario failedRolls must be a non-negative integer.");
		}
		this.#cancel();
		const blackHole: BlackHoleStatus =
			scenario.blackHole === "trapped" ? { status: "trapped", failedRolls } : { status: "free" };
		const base = createGame(this.playerCount);
		const players = base.players.map((player, index) =>
			index === 0
				? {
						...player,
						position: scenario.position,
						credits: scenario.credits ?? STARTING_CREDITS,
						blackHole,
					}
				: player,
		);
		this.game = { ...base, players, currentPlayerIndex: 0, phase: "ready" };
		this.displayPositions = positionsFor(this.game);
		this.motion = null;
		this.move = null;
		this.motionEvents = [];
		this.busy = false;
		this.log = ["Scenario telemetry loaded."];
	}

	private clearE2EHook(): void {
		if (typeof window !== "undefined") delete window.__spaceMonopolyE2E;
	}
}

export const game = new GameStore();
