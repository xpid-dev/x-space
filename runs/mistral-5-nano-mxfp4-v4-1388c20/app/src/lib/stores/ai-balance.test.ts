import { describe, expect, it } from "vitest";
import { chooseAiAction } from "$lib/engine/ai";
import { DEFAULT_MODIFIERS } from "$lib/engine/rules";
import { actingPlayer } from "$lib/engine/state";
import type { PlayerSetup } from "$lib/engine/types";
import { dispatchAiAction } from "./ai-controller";
import { GameController } from "./game.svelte";

function crew(controllers: readonly ("human" | "ai")[]): readonly PlayerSetup[] {
	return controllers.map((controller, index) => ({
		name: `P${index + 1}`,
		color: (["cyan", "amber", "violet", "rose"] as const)[index],
		icon: (["rocket", "satellite", "orbit", "star"] as const)[index],
		controller,
		...(controller === "ai"
			? {
					aiProfile: index % 2 === 0 ? ("conservative" as const) : ("aggressive" as const),
				}
			: {}),
	}));
}

function simulate(players: readonly PlayerSetup[]): void {
	let roll = 0;
	const controller = new GameController(
		"",
		() => [1, 2],
		() => 0,
	);
	controller.start(players);
	let actions = 0;
	while (controller.state?.phase.status !== "victory") {
		const state = controller.state;
		if (!state) throw new Error("Match disappeared");
		const action = chooseAiAction(state, () => (roll++ % 2 === 0 ? 0 : 0.2));
		if (!action) throw new Error("AI stalled before victory");
		const before = controller.state;
		if (actingPlayer(state).controller === "ai") {
			controller.runAiAction(() => dispatchAiAction(controller, action));
		} else {
			dispatchAiAction(controller, action);
		}
		expect(controller.error).toBeNull();
		expect(
			controller.state,
			`action ${action.kind} in ${state.phase.status} for player ${state.currentPlayerIndex}`,
		).not.toBe(before);
		actions += 1;
		expect(actions).toBeLessThan(10000);
	}
	const finalState = controller.state;
	if (finalState?.phase.status !== "victory") throw new Error("Match did not finish");
	expect(finalState.modifiers).toEqual(DEFAULT_MODIFIERS);
	expect(finalState.phase.reason).toBe("elimination");
	expect(finalState.players.filter((player) => !player.bankrupt)).toHaveLength(1);
}

describe("deterministic AI balance simulations", () => {
	it("completes a mixed Human/AI match without a deadlock", () => {
		simulate(crew(["human", "ai"]));
	});

	it("completes an All-AI match without a deadlock", () => {
		simulate(crew(["ai", "ai", "ai", "ai"]));
	});
});
