import { tick } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { createGame, endTurn, payBlackHoleFuel, rollDiceAndMove } from "$lib/engine/game";
import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	WORMHOLE_ALPHA_INDEX,
} from "$lib/engine/rules";
import type { DiceRoll, GameState, MoveTrace, Player, PlayerCount } from "$lib/engine/types";
import {
	ARRIVAL_MS,
	DICE_SETTLE_MS,
	DICE_TUMBLE_MS,
	EARTH_MS,
	FUEL_MS,
	HOP_MS,
	planTrace,
} from "./choreography";

export type Screen = "setup" | "board";
export type Phase =
	| "settled"
	| "tumble"
	| "dice-settle"
	| "flight"
	| "warp"
	| "capture"
	| "arrival"
	| "held"
	| "fuel";

export interface FlightEffect {
	kind: "warp" | "capture";
	stage: "approach" | "resolve" | "exit";
	durationMs: number;
}

export interface EarthPulse {
	id: number;
	amount: number;
	durationMs: number;
}

export interface E2EPrepare {
	position?: number;
	inBlackHole?: boolean;
	blackHoleTurns?: number;
	credits?: number;
	dice?: readonly number[];
}

export interface GameSnapshot {
	phase: Phase;
	state: GameState | null;
	visualPositions: Record<number, number>;
}

export class GameController {
	screen = $state<Screen>("setup");
	game = $state<GameState | null>(null);
	phase = $state<Phase>("settled");
	fx = $state<FlightEffect | null>(null);
	visualPositions = $state<Record<number, number>>({});
	visualPlayers = $state<readonly Player[]>([]);
	displayRoll = $state<DiceRoll | null>(null);
	dispatch = $state<string[]>([]);
	earthPulse = $state<EarthPulse | null>(null);
	flightStep = $state(0);
	reducedMotion = $state(false);
	e2eEnabled = false;
	private generation = 0;
	private earthSequence = 0;
	private earthPulseDone: Promise<boolean> | null = null;
	private frames = new SvelteMap<number, () => void>();
	private timers = new SvelteMap<ReturnType<typeof setTimeout>, () => void>();
	private e2eDice: number[] = [];

	get displayActivePlayer() {
		if (!this.game) return null;
		return this.visualPlayers[this.game.currentPlayerIndex] ?? null;
	}

	private randomDice = (): number => {
		const queued = this.e2eDice.shift();
		return queued ?? Math.floor(Math.random() * 6) + 1;
	};

	private cancelChoreography(): void {
		this.generation += 1;
		this.earthPulse = null;
		this.earthPulseDone = null;
		for (const [timer, cancel] of this.timers) {
			clearTimeout(timer);
			cancel();
		}
		this.timers.clear();
		for (const [frame, cancel] of this.frames) {
			cancelAnimationFrame(frame);
			cancel();
		}
		this.frames.clear();
	}

	private nextFrame(generation: number): Promise<boolean> {
		if (generation !== this.generation) return Promise.resolve(false);
		if (this.reducedMotion) return Promise.resolve(true);
		return new Promise((resolve) => {
			const frame = requestAnimationFrame(() => {
				this.frames.delete(frame);
				resolve(generation === this.generation);
			});
			this.frames.set(frame, () => resolve(false));
		});
	}

	private wait(duration: number, generation: number): Promise<boolean> {
		if (generation !== this.generation) return Promise.resolve(false);
		if (this.reducedMotion || duration <= 0) return Promise.resolve(true);
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				this.timers.delete(timer);
				resolve(generation === this.generation);
			}, duration);
			this.timers.set(timer, () => resolve(false));
		});
	}

	private syncVisualState(): void {
		const players = this.game?.players ?? [];
		this.visualPlayers = players;
		this.visualPositions = Object.fromEntries(
			players.map((player) => [player.id, player.position]),
		);
	}

	private setVisualPosition(playerId: number, position: number): void {
		this.visualPositions = { ...this.visualPositions, [playerId]: position };
	}

	private pulseEarth(amount: number, generation: number): void {
		if (this.reducedMotion) return;
		const id = ++this.earthSequence;
		this.earthPulse = { id, amount, durationMs: EARTH_MS };
		this.earthPulseDone = this.wait(EARTH_MS, generation).then((active) => {
			if (active && generation === this.generation && this.earthPulse?.id === id) {
				this.earthPulse = null;
				this.earthPulseDone = null;
			}
			return active;
		});
	}

	private finish(trace: MoveTrace, generation: number): void {
		if (generation !== this.generation) return;
		this.fx = null;
		this.earthPulse = null;
		this.earthPulseDone = null;
		this.syncVisualState();
		this.phase = "settled";
		const player = this.game?.players.find((candidate) => candidate.id === trace.playerId);
		const callsign = player?.callsign ?? `SHIP-${trace.playerId + 1}`;
		if (trace.fuel) {
			this.dispatch = [
				...this.dispatch,
				`${callsign}: escape thruster burn · ${trace.fuel.amount} CR`,
			];
		} else if (trace.capture) {
			this.dispatch = [
				...this.dispatch,
				`${callsign}: Event Horizon lock — roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR fuel`,
			];
		} else if (trace.wormhole) {
			const name = trace.wormhole.entry === WORMHOLE_ALPHA_INDEX ? "Alpha" : "Beta";
			this.dispatch = [
				...this.dispatch,
				`${callsign} warped via Wormhole ${name} → Sector ${trace.wormhole.exit}`,
			];
		} else if (trace.earthGrants > 0) {
			this.dispatch = [
				...this.dispatch,
				`Earth Flyby: +${trace.earthGrants * EARTH_GRANT} CR Mission Grant credited`,
			];
		} else if (trace.kind === "held") {
			this.dispatch = [...this.dispatch, `${callsign}: Event Horizon hold · awaiting escape`];
		} else {
			this.dispatch = [...this.dispatch, `${callsign} docked at Sector ${trace.destination}`];
		}
	}

	private async finishAfterEffects(trace: MoveTrace, generation: number): Promise<void> {
		if (generation !== this.generation) return;
		if (!this.reducedMotion && this.earthPulseDone) {
			const completed = await this.earthPulseDone;
			if (!completed || generation !== this.generation) return;
		}
		this.finish(trace, generation);
	}

	private async runTrace(
		trace: MoveTrace,
		roll: DiceRoll | null,
		playerId: number,
		generation: number,
		withDice: boolean,
	): Promise<void> {
		if (this.reducedMotion) {
			this.finish(trace, generation);
			return;
		}
		if (withDice && roll) {
			this.displayRoll = roll;
			this.phase = "tumble";
			if (!(await this.wait(DICE_TUMBLE_MS, generation))) return;
			this.phase = "dice-settle";
			if (!(await this.wait(DICE_SETTLE_MS, generation))) return;
		} else {
			this.phase = "fuel";
			if (!(await this.wait(FUEL_MS, generation))) return;
		}
		if (trace.kind === "held" || trace.kind === "paid") {
			this.phase = trace.kind === "held" ? "held" : "fuel";
			if (!(await this.wait(ARRIVAL_MS, generation))) return;
			await this.finishAfterEffects(trace, generation);
			return;
		}

		const { effectKind, approachHops, approachMs, resolveMs, earthPulseIndex } = planTrace(trace);

		this.setVisualPosition(playerId, trace.from);
		this.phase = "flight";
		this.flightStep = 0;
		await tick();
		if (!(await this.nextFrame(generation))) return;
		if (!(await this.nextFrame(generation))) return;
		for (let index = 0; index < trace.path.length; index += 1) {
			if (effectKind && index === trace.path.length - approachHops) {
				this.fx = { kind: effectKind, stage: "approach", durationMs: approachMs + resolveMs };
			}
			if (index === earthPulseIndex) {
				this.pulseEarth(trace.earthGrants * EARTH_GRANT, generation);
			}
			const space = trace.path[index];
			if (space === undefined) continue;
			this.setVisualPosition(playerId, space);
			this.flightStep += 1;
			this.phase = "flight";
			if (!(await this.wait(HOP_MS, generation))) return;
		}
		if (effectKind) {
			this.fx = { kind: effectKind, stage: "resolve", durationMs: resolveMs };
			this.phase = "arrival";
			if (trace.wormhole) {
				const entryMs = Math.floor(resolveMs / 2);
				if (!(await this.wait(entryMs, generation))) return;
				this.setVisualPosition(playerId, trace.wormhole.exit);
				this.flightStep += 1;
				this.fx = { kind: "warp", stage: "exit", durationMs: resolveMs - entryMs };
				if (!(await this.wait(resolveMs - entryMs, generation))) return;
			} else if (!(await this.wait(resolveMs, generation))) return;
			await this.finishAfterEffects(trace, generation);
			return;
		}
		this.phase = "arrival";
		if (!(await this.wait(ARRIVAL_MS, generation))) return;
		await this.finishAfterEffects(trace, generation);
	}

	start(playerCount: PlayerCount): void {
		this.cancelChoreography();
		window.scrollTo({ top: 0, behavior: "auto" });
		this.game = createGame(playerCount);
		this.screen = "board";
		this.phase = "settled";
		this.fx = null;
		this.displayRoll = null;
		this.earthPulse = null;
		this.flightStep = 0;
		this.dispatch = ["Mission launched · fleet awaiting departure clearance"];
		this.e2eDice = [];
		this.syncVisualState();
	}

	reset(): void {
		this.cancelChoreography();
		window.scrollTo({ top: 0, behavior: "auto" });
		this.game = null;
		this.screen = "setup";
		this.phase = "settled";
		this.fx = null;
		this.displayRoll = null;
		this.visualPositions = {};
		this.visualPlayers = [];
		this.earthPulse = null;
		this.flightStep = 0;
		this.dispatch = [];
		this.e2eDice = [];
	}

	roll(): void {
		const game = this.game;
		if (!game || this.phase !== "settled" || game.awaitingEndTurn) return;
		const player = game.players[game.currentPlayerIndex];
		if (!player) return;
		this.cancelChoreography();
		const next = rollDiceAndMove(game, this.randomDice);
		const trace = next.lastMove;
		const roll = next.lastRoll;
		if (!trace || !roll) return;
		this.game = next;
		this.displayRoll = roll;
		this.fx = null;
		this.flightStep = 0;
		this.setVisualPosition(player.id, player.position);
		const generation = this.generation;
		void this.runTrace(trace, roll, player.id, generation, true);
	}

	payFuel(): void {
		const game = this.game;
		if (!game || this.phase !== "settled" || game.awaitingEndTurn) return;
		const player = game.players[game.currentPlayerIndex];
		if (!player?.inBlackHole) return;
		this.cancelChoreography();
		const next = payBlackHoleFuel(game);
		if (next === game || !next.lastMove) return;
		this.game = next;
		const generation = this.generation;
		void this.runTrace(next.lastMove, null, player.id, generation, false);
	}

	endTurn(): void {
		if (!this.game || this.phase !== "settled") return;
		this.game = endTurn(this.game);
		this.fx = null;
		this.displayRoll = null;
		this.phase = "settled";
		this.earthPulse = null;
		this.syncVisualState();
	}

	setReducedMotion(value: boolean): void {
		if (this.reducedMotion === value) return;
		this.reducedMotion = value;
		if (value && this.phase !== "settled") {
			this.cancelChoreography();
			const trace = this.game?.lastMove;
			if (trace) this.finish(trace, this.generation);
			else {
				this.syncVisualState();
				this.phase = "settled";
			}
		}
	}

	enableE2E(): void {
		this.e2eEnabled = true;
	}

	disableE2E(): void {
		this.e2eEnabled = false;
		this.e2eDice = [];
	}

	prepareE2E(scenario: E2EPrepare): void {
		if (!this.e2eEnabled || !this.game || this.phase !== "settled") {
			throw new Error("E2E preparation requires a launched, settled game");
		}
		const game = this.game;
		if (game.awaitingEndTurn) throw new Error("Cannot prepare during a turn");
		const player = game.players[game.currentPlayerIndex];
		if (!player) throw new Error("Active player missing");
		const position = scenario.position;
		if (
			position !== undefined &&
			(!Number.isInteger(position) || position < 0 || position >= BOARD_SIZE)
		) {
			throw new RangeError("Invalid E2E position");
		}
		const inBlackHole = scenario.inBlackHole ?? false;
		if (inBlackHole && position !== undefined && position !== BLACK_HOLE_INDEX) {
			throw new RangeError(`A trapped ship must be at Space ${BLACK_HOLE_INDEX}`);
		}
		const blackHoleTurns = scenario.blackHoleTurns ?? 0;
		if (!Number.isInteger(blackHoleTurns) || blackHoleTurns < 0) {
			throw new RangeError("Invalid E2E trap counter");
		}
		if (!inBlackHole && blackHoleTurns !== 0)
			throw new RangeError("Untrapped ship cannot have trap turns");
		const credits = scenario.credits ?? player.credits;
		if (!Number.isInteger(credits) || credits < 0) throw new RangeError("Invalid E2E credits");
		if (
			scenario.dice &&
			(scenario.dice.length !== 2 ||
				scenario.dice.some((die) => !Number.isInteger(die) || die < 1 || die > 6))
		) {
			throw new RangeError("Invalid E2E dice");
		}
		const nextPosition = inBlackHole ? BLACK_HOLE_INDEX : (position ?? player.position);
		this.game = {
			...game,
			players: game.players.map((candidate) =>
				candidate.id === player.id
					? {
							...candidate,
							position: nextPosition,
							inBlackHole,
							blackHoleTurns,
							credits,
						}
					: candidate,
			),
			awaitingEndTurn: false,
			lastRoll: null,
			lastMove: null,
		};
		this.e2eDice = scenario.dice ? [...scenario.dice] : [];
		this.fx = null;
		this.earthPulse = null;
		this.displayRoll = null;
		this.syncVisualState();
	}

	snapshot(): GameSnapshot {
		return { phase: this.phase, state: this.game, visualPositions: { ...this.visualPositions } };
	}

	destroy(): void {
		this.cancelChoreography();
		this.disableE2E();
	}
}

export const gameController = new GameController();
