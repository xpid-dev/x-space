import { afterEach, describe, expect, it, vi } from "vitest";
import { GameController } from "./game.svelte";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("GameController result commits", () => {
	it("keeps dispatch and the resolved view pending until choreography completes", () => {
		vi.stubGlobal("window", { location: { search: "?e2e=1" } });
		const controller = new GameController();
		controller.startMission(2);
		controller.queueDice([[6, 6]]);

		expect(controller.roll()).not.toBeNull();
		expect(controller.state.turn.phase).toBe("awaiting-end");
		expect(controller.viewState.turn.phase).toBe("awaiting-roll");
		expect(controller.busy).toBe(true);
		expect(controller.dispatch).toHaveLength(1);
		expect(controller.dispatch[0]?.text).toContain("Mission launched");

		controller.completeRoll();
		expect(controller.busy).toBe(false);
		expect(controller.viewState.turn.phase).toBe("awaiting-end");
		expect(controller.dispatch).toHaveLength(2);
		expect(controller.dispatch[0]?.text).toContain("rolled 12");

		controller.completeRoll();
		expect(controller.dispatch).toHaveLength(2);
	});
});
