import { expect, type Page } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type { GamePhase, GameState, PlayerStatus } from "../../src/lib/engine/types";

export function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

export function scenarioAt(
	position: number,
	options: {
		credits?: number;
		status?: PlayerStatus;
		currentPlayerIndex?: number;
		phase?: GamePhase;
	} = {},
): GameState {
	const state = createGame(2);
	const player = state.players[0];
	if (!player) throw new Error("Missing scenario player");
	state.players[0] = {
		...player,
		position,
		credits: options.credits ?? player.credits,
		status: options.status ?? { kind: "active" },
	};
	return {
		...state,
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		phase: options.phase ?? "awaiting-roll",
	};
}

export async function openScenario(
	page: Page,
	state: GameState,
	dice: readonly number[] = [],
): Promise<void> {
	await page.goto("/?test=1");
	await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
	await page.waitForFunction(() => Boolean(window.__SPACE_MONOPOLY_TEST__));
	await page.evaluate(
		({ scenario, values }) => {
			const hook = window.__SPACE_MONOPOLY_TEST__;
			if (!hook) throw new Error("Typed test seam is unavailable");
			hook.loadState(scenario);
			hook.queueDice(values);
		},
		{ scenario: state, values: dice },
	);
	await expect(page.locator('[data-testid="game-screen"]')).toBeVisible();
}

export async function roll(page: Page, dice: readonly number[]): Promise<void> {
	await page.evaluate((values) => {
		const hook = window.__SPACE_MONOPOLY_TEST__;
		if (!hook) throw new Error("Typed test seam is unavailable");
		hook.queueDice(values);
	}, dice);
	await page.getByRole("button", { name: "Roll Dice", exact: true }).click();
}

export async function expectSettled(
	page: Page,
	playerId: string,
	position: number,
	credits?: number,
): Promise<void> {
	await expect(page.locator('[data-testid="game-screen"]')).toHaveAttribute("data-busy", "false");
	await expect(page.locator(`[data-testid="ship-${playerId}"]`)).toHaveAttribute(
		"data-position",
		String(position),
	);
	if (credits !== undefined) {
		await expect(page.locator(`[data-testid="fleet-${playerId}"]`)).toHaveAttribute(
			"data-credits",
			String(credits),
		);
	}
}
