/**
 * Reactive game store (Svelte 5 runes) — the seam between the pure engine
 * and the view layer.
 *
 * Owns: game state, the interruptible choreography director (staged 3D beats
 * over already-settled engine state), presentation state for the board/HUD,
 * the Mission Dispatch log, and a typed E2E test seam (`window.__xspace`).
 *
 * The engine settles synchronously; `roll()` applies the settled state
 * immediately and lets the director animate toward it. `prefers-reduced-motion`
 * (or an empty plan) collapses everything to instant updates. New games and
 * resets cancel queued beats via a generation token — zero orphaned timers.
 */
import { SvelteSet } from "svelte/reactivity";
import { type ChoreographyBeat, planChoreography } from "$lib/components/hud/choreography";
import { BOARD_SIZE, EARTH_INDEX, WORMHOLE_ALPHA_INDEX } from "$lib/engine/board";
import {
	createGame,
	endTurn as engineEndTurn,
	payBlackHoleFuel,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { Dice, GameState, MoveTrace } from "$lib/engine/types";

export type DicePhase = "idle" | "tumbling" | "settled";

export interface FlightView {
	playerIndex: number;
	/** Ring position the ship departs from (pre-move). */
	startPos: number;
	path: readonly number[];
	/** Index into `path` of the tile currently flown to (-1 = start tile). */
	step: number;
	tileMs: number;
}

export type FxKind = "flyby" | "warp" | "capture";

export interface ActiveFx {
	id: number;
	kind: FxKind;
	from: number;
	to: number;
}

/** JSON-safe view of the game state for the E2E seam. */
export interface GameStateSnapshot {
	players: readonly {
		id: number;
		name: string;
		pos: number;
		credits: number;
		inBlackHole: boolean;
		blackHoleTurns: number;
	}[];
	currentPlayerIndex: number;
	turnCount: number;
	phase: string;
	dice: Dice | null;
}

interface GameStoreState {
	game: GameState | null;
	settling: boolean;
	/** Monotonic counter: +1 per completed roll settle (E2E seam). */
	settledRevision: number;
	dice: Dice | null;
	dicePhase: DicePhase;
	diceTumbleMs: number;
	flight: FlightView | null;
	fxList: ActiveFx[];
	log: string[];
}

export const gameStore = $state<GameStoreState>({
	game: null,
	settling: false,
	settledRevision: 0,
	dice: null,
	dicePhase: "idle",
	diceTumbleMs: 700,
	flight: null,
	fxList: [],
	log: [],
});

let choreographyGeneration = 0;
const pendingTimers = new SvelteSet<ReturnType<typeof setTimeout>>();
let fxCounter = 0;
/** Scripted die faces queued by the E2E seam; consumed one roll at a time. */
let diceOverrides: number[] = [];

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** RNG handed to the engine: E2E dice overrides first, then Math.random. */
function deckRng(): number {
	const override = diceOverrides.shift();
	if (override !== undefined) return (override - 0.5) / 6;
	return Math.random();
}

function cancelChoreography(): void {
	choreographyGeneration += 1;
	for (const timer of pendingTimers) clearTimeout(timer);
	pendingTimers.clear();
	gameStore.settling = false;
	gameStore.flight = null;
	gameStore.fxList = [];
}

function wait(ms: number, generation: number): Promise<boolean> {
	return new Promise((resolve) => {
		const timer = setTimeout(() => {
			pendingTimers.delete(timer);
			resolve(generation === choreographyGeneration);
		}, ms);
		pendingTimers.add(timer);
	});
}

function addFx(
	kind: FxKind,
	durationMs: number,
	generation: number,
	from: number,
	to: number,
): void {
	fxCounter += 1;
	const id = fxCounter;
	gameStore.fxList = [...gameStore.fxList, { id, kind, from, to }];
	void (async () => {
		const alive = await wait(durationMs, generation);
		if (alive) gameStore.fxList = gameStore.fxList.filter((fx) => fx.id !== id);
	})();
}

function sectorLabel(index: number): string {
	return `Sector ${String(index).padStart(2, "0")}`;
}

function traceLogLines(trace: MoveTrace, state: GameState): string[] {
	const player = state.players[trace.playerIndex];
	if (!player) return [];
	const [dieA, dieB] = trace.dice;
	const lines: string[] = [`${player.name} rolls ${dieA} + ${dieB} = ${dieA + dieB}`];
	if (trace.earthPayout > 0) {
		lines.push("Earth Flyby: +200 CR Mission Grant credited");
	}
	if (trace.warp) {
		const portal = trace.warp.from === WORMHOLE_ALPHA_INDEX ? "Alpha" : "Beta";
		lines.push(`${player.name} warped via Wormhole ${portal} → ${sectorLabel(trace.warp.to)}`);
		if (trace.warp.payout > 0) {
			lines.push("Warp leg crossed Earth: +200 CR Mission Grant credited");
		}
	}
	if (trace.captured) {
		lines.push("Event Horizon lock — roll doubles or burn 50 CR thruster fuel");
	}
	if (trace.escape?.kind === "doubles") {
		lines.push("Doubles! Event Horizon released — engines free");
	}
	if (trace.escape?.kind === "auto-fuel") {
		lines.push("Third miss — fuel auto-burned (−50 CR), ship rests at Sector 14");
	}
	if (trace.path.length === 0 && !trace.escape && player.inBlackHole) {
		lines.push(`Escape failed — gravity holds (${player.blackHoleTurns}/3)`);
	}
	return lines;
}

function pushLog(lines: string[]): void {
	gameStore.log = [...gameStore.log, ...lines].slice(-40);
}

/** Launch a new match; any in-flight choreography is cancelled. */
export function startGame(playerCount: number): void {
	cancelChoreography();
	diceOverrides = [];
	gameStore.game = createGame(playerCount, { rng: deckRng });
	gameStore.dice = null;
	gameStore.dicePhase = "idle";
	gameStore.log = [];
	pushLog([
		`Mission start — ${playerCount} ships deployed to the orbital ring`,
		`${gameStore.game.players[0]?.name ?? "Vanguard"} holds the first turn`,
	]);
}

/** Abort the match and return to the Setup screen. */
export function resetToSetup(): void {
	cancelChoreography();
	diceOverrides = [];
	gameStore.game = null;
	gameStore.dice = null;
	gameStore.dicePhase = "idle";
	gameStore.log = [];
}

/** Roll for the active player and run the staged choreography toward it. */
export function roll(): void {
	const game = gameStore.game;
	if (!game || gameStore.settling || game.phase !== "roll") return;
	cancelChoreography();
	const result = rollDiceAndMove(game);
	gameStore.game = result.state;
	pushLog(traceLogLines(result.trace, result.state));

	const beats = planChoreography(result.trace, prefersReducedMotion());
	if (beats.length === 0) {
		// Reduced motion: instant settle, DOM reaches the settled state at once.
		gameStore.dice = result.trace.dice;
		gameStore.dicePhase = "settled";
		gameStore.settledRevision += 1;
		return;
	}
	const generation = choreographyGeneration;
	gameStore.settling = true;
	void runBeats(beats, result.trace, generation);
}

async function runBeats(
	beats: readonly ChoreographyBeat[],
	trace: MoveTrace,
	generation: number,
): Promise<void> {
	for (const beat of beats) {
		if (generation !== choreographyGeneration) return;
		switch (beat.kind) {
			case "dice-tumble": {
				gameStore.dice = beat.dice ?? null;
				gameStore.diceTumbleMs = beat.durationMs;
				gameStore.dicePhase = "tumbling";
				break;
			}
			case "dice-settle": {
				gameStore.dicePhase = "settled";
				break;
			}
			case "flight": {
				await runFlight(beat, trace, generation);
				continue;
			}
			case "warp": {
				addFx("warp", beat.durationMs, generation, beat.from ?? 0, beat.to ?? 0);
				if (trace.warp !== null && trace.warp.payout > 0 && trace.earthPayout === 0) {
					addFx("flyby", 650, generation, EARTH_INDEX, EARTH_INDEX);
				}
				break;
			}
			case "capture": {
				addFx("capture", beat.durationMs, generation, beat.to ?? 0, beat.to ?? 0);
				break;
			}
			case "arrival": {
				// Pause beat: the arrival pulse rides on the flight layer.
				break;
			}
		}
		const alive = await wait(beat.durationMs, generation);
		if (!alive) return;
	}
	if (generation === choreographyGeneration) {
		gameStore.settling = false;
		gameStore.flight = null;
		gameStore.dicePhase = "settled";
		gameStore.settledRevision += 1;
	}
}

async function runFlight(
	beat: ChoreographyBeat,
	trace: MoveTrace,
	generation: number,
): Promise<void> {
	const path = beat.path ?? [];
	const tileMs = beat.tileMs ?? 200;
	let current: FlightView = {
		playerIndex: trace.playerIndex,
		startPos: trace.startPos,
		path,
		step: -1,
		tileMs,
	};
	gameStore.flight = current;
	const flybyArmed = trace.earthPayout > 0 && path.includes(EARTH_INDEX);
	for (let step = 0; step < path.length; step += 1) {
		current = { ...current, step };
		gameStore.flight = current;
		const alive = await wait(tileMs, generation);
		if (!alive) return;
		if (flybyArmed && path[step] === EARTH_INDEX) {
			addFx("flyby", 650, generation, EARTH_INDEX, EARTH_INDEX);
		}
	}
}

/** End the resolved turn (blocked mid-choreography by the UI/store guard). */
export function endTurn(): void {
	const game = gameStore.game;
	if (!game || gameStore.settling || game.phase !== "resolved") return;
	gameStore.game = engineEndTurn(game);
}

/** Voluntary thruster-fuel burn to escape the Black Hole. */
export function burnFuel(): void {
	const game = gameStore.game;
	if (!game || gameStore.settling || game.phase !== "roll") return;
	const player = game.players[game.currentPlayerIndex];
	if (!player?.inBlackHole) return;
	gameStore.game = payBlackHoleFuel(game);
	pushLog([`${player.name} burned 50 CR thruster fuel — Event Horizon cleared`]);
}

export interface XSpaceTestHook {
	/** Script the next roll's dice (two faces, 1–6). */
	forceDice(dice: readonly [number, number]): void;
	/** Teleport a player to a ring position (clears any trap state). */
	forcePosition(playerIndex: number, pos: number): void;
	/** JSON-safe snapshot of the current game state. */
	snapshot(): GameStateSnapshot | null;
}

declare global {
	interface Window {
		__xspace?: XSpaceTestHook;
	}
}

/**
 * Register the typed E2E test seam. Works in production builds (Playwright
 * runs `vite preview`); never gates on DEV. Idempotent.
 */
export function registerTestHook(): void {
	if (typeof window === "undefined") return;
	window.__xspace = {
		forceDice(dice) {
			diceOverrides = [dice[0], dice[1]];
		},
		forcePosition(playerIndex, pos) {
			const game = gameStore.game;
			if (!game) throw new Error("__xspace.forcePosition: no active game");
			if (pos < 0 || pos >= BOARD_SIZE) {
				throw new Error(`__xspace.forcePosition: position out of range: ${pos}`);
			}
			const players = game.players.map((player, i) =>
				i === playerIndex ? { ...player, pos, inBlackHole: false, blackHoleTurns: 0 } : player,
			);
			gameStore.game = { ...game, players };
		},
		snapshot() {
			const game = gameStore.game;
			if (!game) return null;
			return {
				players: game.players.map((player) => ({
					id: player.id,
					name: player.name,
					pos: player.pos,
					credits: player.credits,
					inBlackHole: player.inBlackHole,
					blackHoleTurns: player.blackHoleTurns,
				})),
				currentPlayerIndex: game.currentPlayerIndex,
				turnCount: game.turnCount,
				phase: game.phase,
				dice: game.dice ? [...game.dice] : null,
			};
		},
	};
}
