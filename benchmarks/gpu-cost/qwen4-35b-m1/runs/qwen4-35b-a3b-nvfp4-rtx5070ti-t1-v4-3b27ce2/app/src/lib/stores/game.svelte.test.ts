/**
 * View-store regression tests. The reduced-motion path returns before any
 * timer is scheduled; the normal-motion path is driven through the test seam
 * with a minimal window stub (node test env).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gameUi } from "./game.svelte";

beforeEach(() => {
	vi.stubGlobal("window", {
		// Timers never fire on their own: the choreography is always cancelled
		// via settle(), whose wake() resolves the pending sleep. Keeps the unit
		// test wall-clock-free and deterministic.
		setTimeout: () => 0,
		clearTimeout: () => {},
	});
});

afterEach(() => {
	vi.unstubAllGlobals();
	gameUi.backToSetup();
});

describe("gameUi reduced-motion roll", () => {
	it("never leaks hiddenDockedId when choreography collapses to 0ms", async () => {
		gameUi.setReducedMotion(true);
		gameUi.launch(2);
		gameUi.setNextDice(2, 3); // 0 + 5 → sector 5

		await gameUi.roll();

		// The engine settled the move…
		expect(gameUi.game?.players[0]?.position).toBe(5);
		// …and the token must remain visibly docked: no flight overlay carries
		// it under reduced motion, so hiddenDockedId/flight must stay cleared.
		expect(gameUi.hiddenDockedId).toBeNull();
		expect(gameUi.flight).toBeNull();
		expect(gameUi.isBusy()).toBe(false);

		gameUi.setReducedMotion(false);
	});
});

describe("gameUi normal-motion roll", () => {
	it("hides the docked token only while a flight run is active", async () => {
		gameUi.launch(2);
		gameUi.setNextDice(2, 3);

		const roll = gameUi.roll();
		// Mid-flight the docked token is hidden (the overlay carries it)…
		expect(gameUi.hiddenDockedId).toBe("p1");
		expect(gameUi.isBusy()).toBe(true);

		gameUi.settle(); // cancels the run and snaps visuals to settled
		await roll;

		expect(gameUi.hiddenDockedId).toBeNull();
		expect(gameUi.flight).toBeNull();
		expect(gameUi.isBusy()).toBe(false);
		expect(gameUi.game?.players[0]?.position).toBe(5);
	});
});
