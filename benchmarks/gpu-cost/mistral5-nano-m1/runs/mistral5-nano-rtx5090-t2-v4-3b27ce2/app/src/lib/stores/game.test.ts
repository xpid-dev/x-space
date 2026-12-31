import { describe, expect, it } from "vitest";
import { GameController } from "./game.svelte";

function roll(
	controller: GameController,
	first: 1 | 2 | 3 | 4 | 5 | 6,
	second: 1 | 2 | 3 | 4 | 5 | 6,
): void {
	const result = controller.roll({ first, second });
	if (!result) throw new Error("Expected the controller to accept the roll");
	controller.finishAction();
}

describe("game presentation", () => {
	it("keeps the settled HUD and dispatch unchanged until flight completion", () => {
		const controller = new GameController();
		controller.launch(2);
		const settled = controller.viewGame;
		const result = controller.roll({ first: 1, second: 2 });
		if (!result) throw new Error("Expected the controller to accept the roll");

		expect(controller.game).not.toBe(settled);
		expect(controller.viewGame).toBe(settled);
		expect(controller.actionLocked).toBe(true);
		expect(controller.dispatch).toEqual(["Mission launched · all fleets docked at Earth"]);

		controller.finishAction();
		expect(controller.viewGame).toBe(controller.game);
		expect(controller.actionLocked).toBe(false);
		expect(controller.dispatch.at(-1)).toBe("VANGUARD-1 docked at Andromeda");
	});

	it("uses canonical fuel and trapped-turn values in dispatch copy", () => {
		const controller = new GameController();
		controller.launch(2);
		roll(controller, 6, 6);
		controller.endTurn();
		roll(controller, 1, 1);
		controller.endTurn();
		roll(controller, 1, 1);
		expect(controller.dispatch.at(-1)).toContain("50 CR");

		controller.endTurn();
		roll(controller, 1, 1);
		controller.endTurn();
		roll(controller, 1, 2);
		expect(controller.dispatch.at(-1)).toContain("trapped turn 1/3");
	});
});
