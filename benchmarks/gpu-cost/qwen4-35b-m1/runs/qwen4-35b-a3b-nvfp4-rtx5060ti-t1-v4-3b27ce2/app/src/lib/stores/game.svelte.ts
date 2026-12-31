/**
 * Reactive game controller (Svelte 5 runes) wrapping the pure engine.
 *
 * The engine settles synchronously; this store applies transitions, keeps a
 * view-layer "visual tile" pin so tokens can animate hop-by-hop toward
 * settled state, and drives the choreography adapter registered by the board
 * screen. Also hosts the opt-in E2E test seam (`?xspace-seam=1`).
 */

import type { ChoreographyHooks } from "$lib/components/hud/choreography";
import { createGame, endTurn, rollDiceAndMove } from "$lib/engine/game";
import type { GameState, Player, PlayerCount, Rng, TurnResult } from "$lib/engine/types";

export type Screen = "setup" | "board";

/** View-layer adapter that plays staged beats over settled engine state. */
export interface TurnViewAdapter {
	playTurn(playerId: number, result: TurnResult, hooks: ChoreographyHooks): Promise<void>;
	cancel(): void;
}

const MAX_LOG_LINES = 40;
const SEAM_FLAG = "xspace-seam";

function orbit(index: number): string {
	return index.toString().padStart(2, "0");
}

/** rng resolving to the given dice faces in order (one call per die). */
function sequenceRng(dice: readonly [number, number]): Rng {
	let consumed = 0;
	return () => {
		const face = consumed === 0 ? dice[0] : dice[1];
		consumed += 1;
		return (face - 0.5) / 6;
	};
}

class GameController {
	state = $state<GameState | null>(null);
	screen = $state<Screen>("setup");
	busy = $state(false);
	log = $state<string[]>([]);
	diceFaces = $state<readonly [number, number] | null>(null);
	/** Per-player visual tile pins during choreography; null = follow engine. */
	visualTiles = $state<number[] | null>(null);

	#rng: () => number = Math.random;
	#seamDice: readonly [number, number] | null = null;
	#adapter: TurnViewAdapter | null = null;

	get activePlayer(): Player | null {
		const state = this.state;
		if (!state) return null;
		return state.players[state.currentPlayerIndex] ?? null;
	}

	/** Visual tile for a player token (pinned mid-flight, else engine pos). */
	visualTile(playerId: number): number {
		const player = this.state?.players[playerId];
		if (!player) return 0;
		return this.visualTiles?.[playerId] ?? player.pos;
	}

	setVisualTile(playerId: number, tile: number): void {
		const players = this.state?.players ?? [];
		if (!this.visualTiles) this.visualTiles = players.map((player) => player.pos);
		this.visualTiles[playerId] = tile;
	}

	setViewAdapter(adapter: TurnViewAdapter | null): void {
		this.#adapter = adapter;
	}

	start(playerCount: PlayerCount): void {
		this.#adapter?.cancel();
		this.state = createGame(playerCount);
		this.screen = "board";
		this.busy = false;
		this.diceFaces = null;
		this.visualTiles = null;
		this.log = [
			`Mission start — ${playerCount}-ship fleet deployed to Earth (Sector ${orbit(0)}).`,
			"Cassini telemetry uplink established — all decks nominal.",
			"Ion dice battery charged. Awaiting first dispatch.",
		];
	}

	abandon(): void {
		this.#adapter?.cancel();
		this.busy = false;
		this.visualTiles = null;
		this.diceFaces = null;
		this.state = null;
		this.screen = "setup";
		this.log = [];
	}

	/** Roll for the active seat: engine settles sync, view animates after. */
	async roll(): Promise<void> {
		const state = this.state;
		if (!state || this.busy || state.turnPhase !== "roll") return;
		const playerId = state.currentPlayerIndex;
		const rng = this.#seamDice ? sequenceRng(this.#seamDice) : this.#rng;
		this.#seamDice = null;

		const pinned = state.players.map((player) => player.pos);
		const { state: next, result } = rollDiceAndMove(state, rng);
		this.visualTiles = pinned;
		this.state = next;
		this.diceFaces = result.dice;
		this.busy = true;
		this.#pushDispatch(playerId, result);

		// Always hand the turn to the choreographer: under prefers-reduced-motion
		// its playTurn takes the instant branch (visual tile + dice faces snap
		// directly), so the dice cubes still orient to the rolled faces.
		if (!this.#adapter) {
			this.busy = false;
			this.visualTiles = null;
			return;
		}
		try {
			await this.#adapter.playTurn(playerId, result, {
				setVisualTile: (id, tile) => this.setVisualTile(id, tile),
			});
		} finally {
			this.busy = false;
			this.visualTiles = null;
		}
	}

	endTurnAction(): void {
		const state = this.state;
		if (!state || this.busy || state.turnPhase !== "end") return;
		this.state = endTurn(state);
		this.diceFaces = null;
		this.visualTiles = null;
		const next = this.activePlayer;
		if (next) this.#pushLine(`Turn handoff — ${next.callsign} assumes command`);
	}

	// ——— E2E seam controls (inert unless ?xspace-seam=1) ———

	useSeamDice(d1: number, d2: number): void {
		const face = (value: number): number => Math.min(6, Math.max(1, Math.round(value)));
		this.#seamDice = [face(d1), face(d2)];
	}

	placeShip(playerIndex: number, pos: number): void {
		const state = this.state;
		if (!state) return;
		this.#adapter?.cancel();
		this.busy = false;
		this.visualTiles = null;
		const players = state.players.map((player) => ({ ...player }));
		const player = players[playerIndex];
		if (player) {
			player.pos = ((pos % 28) + 28) % 28;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
		}
		this.state = { ...state, players, turnPhase: "roll" };
	}

	// ——— dispatch log ———

	#pushLine(line: string): void {
		this.log = [line, ...this.log].slice(0, MAX_LOG_LINES);
	}

	#pushDispatch(playerId: number, result: TurnResult): void {
		const player = this.state?.players[playerId];
		const name = player?.callsign ?? `SEAT ${playerId + 1}`;
		this.#pushLine(
			`${name} rolled ${result.dice[0]} + ${result.dice[1]}${result.doubles ? " — DOUBLES" : ""}`,
		);
		const warp = result.wormholeWarp;
		if (warp) {
			const gate = warp.from === 7 ? "Alpha" : "Beta";
			this.#pushLine(
				`${name} warped via Wormhole ${gate} → Sector ${orbit(warp.to)}${warp.grant ? " · Earth crossing" : ""}`,
			);
		} else if (result.steps.length > 0) {
			this.#pushLine(`${name} → Sector ${orbit(result.landedOn)}`);
		}
		if (result.earthGrant) this.#pushLine("Earth flyby: +200 CR mission grant credited");
		switch (result.blackHole) {
			case "captured":
				this.#pushLine(`Event horizon lock — ${name} trapped at Sector ${orbit(14)}`);
				break;
			case "trapped":
				this.#pushLine(`${name} strains against the event horizon — trap holds`);
				break;
			case "freed":
				this.#pushLine(`Doubles! ${name} breaks the event horizon`);
				break;
			case "escaped-fuel":
				this.#pushLine(`${name} burns 50 CR thruster fuel to escape`);
				break;
			case "escaped-auto":
				this.#pushLine(`Gravity winch: ${name} auto-pays fuel — credits clamped`);
				break;
			case undefined:
				break;
		}
	}
}

export const game = new GameController();

// ——— typed E2E test seam (runtime opt-in via query param) ———

export interface XSpaceSeam {
	getState(): GameState | null;
	setDice(d1: number, d2: number): void;
	place(playerIndex: number, pos: number): void;
	isBusy(): boolean;
	posOf(playerIndex: number): number | undefined;
	creditsOf(playerIndex: number): number | undefined;
	blackHoleTurnsOf(playerIndex: number): number | undefined;
}

let seamInstalled = false;

/**
 * Exposes `window.__xspace` only when the app is loaded with
 * `?xspace-seam=1`. Inert in normal play — no globals, no behaviour change.
 */
export function installTestSeam(): void {
	if (seamInstalled) return;
	seamInstalled = true;
	if (!window.location.search.includes(SEAM_FLAG)) return;
	const seam: XSpaceSeam = {
		getState: () => (game.state ? structuredClone(game.state) : null),
		setDice: (d1, d2) => game.useSeamDice(d1, d2),
		place: (playerIndex, pos) => game.placeShip(playerIndex, pos),
		isBusy: () => game.busy,
		posOf: (playerIndex) => game.state?.players[playerIndex]?.pos,
		creditsOf: (playerIndex) => game.state?.players[playerIndex]?.credits,
		blackHoleTurnsOf: (playerIndex) => game.state?.players[playerIndex]?.blackHoleTurns,
	};
	window.__xspace = seam;
}

declare global {
	interface Window {
		__xspace?: XSpaceSeam;
	}
}
