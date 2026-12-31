import { afterEach, describe, expect, it, vi } from "vitest";
import { game } from "./game.svelte";

afterEach(() => {
	game.destroy();
	game.reset();
	game.setReducedMotion(false);
	vi.useRealTimers();
});

describe("view-store cancellation", () => {
	it("clears cancelled motion and can start a later turn", async () => {
		game.setReducedMotion(false);
		game.launch(2);
		const cancelledRoll = game.roll([1, 1]);
		expect(game.busy).toBe(true);
		game.destroy();
		await cancelledRoll;
		expect(game.busy).toBe(false);
		expect(game.motion).toBeNull();
		expect(game.move).toBeNull();

		game.setReducedMotion(true);
		game.launch(2);
		await game.roll([1, 1]);
		expect(game.busy).toBe(false);
		expect(game.motion).toBeNull();
		expect(game.currentPlayer.position).toBe(2);
	});

	it("keeps the Earth flyby alive after the turn settles", async () => {
		vi.useFakeTimers();
		game.setReducedMotion(false);
		game.launch(2);
		const players = game.game.players.map((player, index) =>
			index === 0 ? { ...player, position: 26 } : player,
		);
		game.game = { ...game.game, players, currentPlayerIndex: 0, phase: "ready" };
		game.displayPositions = { 0: 26, 1: 0 };

		const rolling = game.roll([2, 2]);
		await vi.advanceTimersByTimeAsync(650 + 180 + 2 * 160);
		expect(game.earthFx).not.toBeNull();
		await vi.advanceTimersByTimeAsync(2 * 160 + 180);
		await rolling;
		expect(game.busy).toBe(false);
		expect(game.displayPositions[0]).toBe(2);
		expect(game.earthFx).not.toBeNull();

		await vi.advanceTimersByTimeAsync(200);
		expect(game.earthFx).toBeNull();
	});
});
