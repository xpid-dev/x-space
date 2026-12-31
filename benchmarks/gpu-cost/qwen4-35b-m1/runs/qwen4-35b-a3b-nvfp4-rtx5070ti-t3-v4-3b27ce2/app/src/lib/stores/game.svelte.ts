/**
 * Reactive game store (Svelte 5 runes) — the view layer's single entry point
 * into the pure engine. Engine transitions settle synchronously; this store
 * swaps in the new frozen state and hands the turn's choreography plan to the
 * view-layer director.
 */
import { BOARD_SIZE } from "$lib/engine/board";
import {
	createGame,
	EARTH_GRANT,
	endTurn as engineEndTurn,
	payFuel as enginePayFuel,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { GameState, Player, PlayerCount, Rng } from "$lib/engine/types";
import { choreography, type TurnPlan } from "./choreography.svelte";

export type Screen = "setup" | "board";

interface MoveSnapshot {
	pos: number;
	credits: number;
	inBlackHole: boolean;
}

/** Derive the staged beat plan by observing the settled transition (view-layer
 *  interpretation — rules themselves live only in the engine). */
function buildTurnPlan(before: MoveSnapshot, after: GameState, playerId: number): TurnPlan {
	const player = after.players.find((candidate) => candidate.id === playerId);
	const dice = after.dice;
	const emptyPlan: TurnPlan = {
		playerId,
		dice: [1, 1],
		path: [],
		warp: null,
		captured: false,
		grant: 0,
	};
	if (!player || !dice) return emptyPlan;

	const total = dice[0] + dice[1];
	const landing = (before.pos + total) % BOARD_SIZE;
	const moved = player.pos !== before.pos;
	const warp = moved && player.pos !== landing ? { from: landing, to: player.pos } : null;

	const path: number[] = [];
	if (moved) {
		const end = warp ? warp.from : player.pos;
		const steps = (end - before.pos + BOARD_SIZE) % BOARD_SIZE;
		let cursor = before.pos;
		for (let i = 0; i < steps; i += 1) {
			cursor = (cursor + 1) % BOARD_SIZE;
			path.push(cursor);
		}
	}

	const creditDelta = player.credits - before.credits;
	return {
		playerId,
		dice: [dice[0], dice[1]],
		path,
		warp,
		captured: player.inBlackHole && !before.inBlackHole,
		grant: creditDelta >= EARTH_GRANT ? creditDelta : 0,
	};
}

class GameStore {
	screen = $state<Screen>("setup");
	game = $state<GameState | null>(null);
	/** True while choreography is playing — all turn inputs are gated. */
	busy = $state(false);
	/** Test seam: dice forced onto the next roll (consumed once). */
	forcedDice = $state<[number, number] | null>(null);

	get players(): readonly Player[] {
		return this.game?.players ?? [];
	}

	get activePlayer(): Player | null {
		if (!this.game) return null;
		return this.game.players[this.game.currentPlayerIndex] ?? null;
	}

	get canRoll(): boolean {
		return this.game?.phase === "await-roll" && !this.busy;
	}

	get canEndTurn(): boolean {
		return this.game?.phase === "await-end" && !this.busy;
	}

	get isTrapped(): boolean {
		return this.activePlayer?.inBlackHole ?? false;
	}

	start(playerCount: PlayerCount): void {
		choreography.cancel();
		this.game = createGame(playerCount);
		choreography.snapTo(this.game.players);
		this.forcedDice = null;
		this.busy = false;
		this.screen = "board";
	}

	newGame(): void {
		choreography.cancel();
		this.game = null;
		this.forcedDice = null;
		this.busy = false;
		this.screen = "setup";
	}

	roll(): void {
		if (!this.game || this.busy || this.game.phase !== "await-roll") return;
		const player = this.game.players[this.game.currentPlayerIndex];
		if (!player) return;
		const before: MoveSnapshot = {
			pos: player.pos,
			credits: player.credits,
			inBlackHole: player.inBlackHole,
		};
		const next = rollDiceAndMove(this.game, this.nextRng());
		this.game = next;
		const plan = buildTurnPlan(before, next, player.id);
		this.busy = true;
		void this.runChoreography(plan);
	}

	endTurn(): void {
		if (!this.game || this.busy) return;
		this.game = engineEndTurn(this.game);
	}

	payFuel(): void {
		if (!this.game || this.busy) return;
		this.game = enginePayFuel(this.game);
	}

	/** Test seam: reposition a commander without landing rules. */
	place(playerId: number, pos: number): void {
		if (!this.game) return;
		const normalized = ((pos % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
		this.game = {
			...this.game,
			players: this.game.players.map((player) =>
				player.id === playerId
					? { ...player, pos: normalized, inBlackHole: false, blackHoleTurns: 0 }
					: player,
			),
		};
		choreography.snapTo(this.game.players);
	}

	private async runChoreography(plan: TurnPlan): Promise<void> {
		try {
			await choreography.playTurn(plan);
		} finally {
			this.busy = false;
		}
	}

	/** Forced dice from the test seam, otherwise live randomness. */
	private nextRng(): Rng {
		const forced = this.forcedDice;
		if (forced) {
			this.forcedDice = null;
			const [first, second] = forced;
			let call = 0;
			return () => {
				const face = call === 0 ? first : second;
				call += 1;
				return (face - 0.5) / 6;
			};
		}
		return Math.random;
	}
}

export const gameStore = new GameStore();
