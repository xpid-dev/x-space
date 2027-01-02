import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seededRng } from "$lib/engine/cards";
import { createGame } from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import { AI_BEAT_NORMAL_MS, AiDriver, type AiDriverHost } from "./aiDriver";

function aiGame(): GameState {
	return createGame(2, {
		rng: seededRng(42),
		configs: [
			{
				name: "P0",
				hull: "vanguard",
				color: "#4be1ff",
				controller: "ai",
				aiProfile: "conservative",
			},
			{ name: "P1", hull: "cassini", color: "#ffb84d", controller: "human", aiProfile: null },
		],
	});
}

describe("AiDriver help-overlay pause", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	function makeHost() {
		const state = {
			game: aiGame() as GameState | null,
			board: true,
			dispatched: [] as { kind: string }[],
		};
		const host: AiDriverHost = {
			getGame: () => state.game,
			isAnimating: () => false,
			isBoard: () => state.board,
			isAiTurn: () => state.game?.players[state.game.currentPlayerIndex]?.controller === "ai",
			getAiSpeed: () => "normal",
			isReducedMotion: () => false,
			dispatch: (action) => {
				state.dispatched.push(action);
				return true;
			},
		};
		return { state, host };
	}

	it("pauses while off-board (Help) and resumes on return instead of dying", () => {
		const { state, host } = makeHost();
		const driver = new AiDriver(host);
		driver.kick();

		vi.advanceTimersByTime(AI_BEAT_NORMAL_MS);
		expect(state.dispatched).toHaveLength(1);

		// Opening Help leaves the board screen; the loop must stay alive.
		state.board = false;
		vi.advanceTimersByTime(AI_BEAT_NORMAL_MS * 3);
		expect(state.dispatched).toHaveLength(1);
		expect(driver.isRunning).toBe(true);

		// Closing Help returns to the board: the next beat dispatches again.
		state.board = true;
		vi.advanceTimersByTime(AI_BEAT_NORMAL_MS);
		expect(state.dispatched).toHaveLength(2);
		expect(driver.isRunning).toBe(true);
		driver.destroy();
	});

	it("stop() while paused stays terminal (reset must not resurrect)", () => {
		const { state, host } = makeHost();
		const driver = new AiDriver(host);
		driver.kick();
		state.board = false;
		vi.advanceTimersByTime(AI_BEAT_NORMAL_MS);
		driver.stop();
		state.board = true;
		vi.advanceTimersByTime(AI_BEAT_NORMAL_MS * 3);
		expect(state.dispatched).toHaveLength(0);
		expect(driver.isRunning).toBe(false);
	});

	it("stops on gameOver instead of rescheduling", () => {
		const { state, host } = makeHost();
		const driver = new AiDriver(host);
		if (state.game) state.game = { ...state.game, phase: "gameOver", winnerId: "p0" };
		driver.kick();
		vi.advanceTimersByTime(AI_BEAT_NORMAL_MS * 2);
		expect(state.dispatched).toHaveLength(0);
		expect(driver.isRunning).toBe(false);
	});
});
