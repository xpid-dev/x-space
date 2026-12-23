/**
 * Milestone 1 E2E: movement, wrap-around, wormholes, and Black Hole behavior
 * against the built preview. Dice are deterministic via the typed test seam;
 * every assertion targets settled observable state (token data attributes,
 * HUD text, engine state) — no blind sleeps. Runs at both viewports via the
 * Playwright projects.
 */
import { expect, test } from "@playwright/test";
import { collectErrors, endTurn, getState, roll, startMatch } from "./support";

test.describe("movement & special spaces", () => {
	test("setup gates the board; rolls move ships and rotate turns", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 1, 2, "3");
		await endTurn(page);
		await roll(page, 1, 4, 4, "8");
		await endTurn(page);
		await roll(page, 0, 2, 3, "8");
		await endTurn(page);

		// Turn rotated back around: 0 → 1 → 0 → 1.
		await expect(page.getByTestId("hud-player-1")).toHaveAttribute("data-active", "true");
		expect(errors).toEqual([]);
	});

	test("wrap-around past Earth pays the grant exactly once", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		// March both pilots to 24 with [6,6] rolls.
		await roll(page, 0, 6, 6, "12");
		await endTurn(page);
		await roll(page, 1, 6, 6, "12");
		await endTurn(page);
		await roll(page, 0, 6, 6, "24");
		await endTurn(page);
		await roll(page, 1, 6, 6, "24");
		await endTurn(page);

		// 24 + 12 = 36 → wraps to 8 and crosses Earth: +200, once.
		await roll(page, 0, 6, 6, "8");
		const state = await getState(page);
		expect(state?.players[0].credits).toBe(1700);
		expect(state?.players[0].position).toBe(8);
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,700");
		expect(errors).toEqual([]);
	});

	test("Wormhole Alpha (7) warps to 21 without a grant", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 3, 4, "21"); // lands 7 → warps to 21
		const state = await getState(page);
		expect(state?.players[0].position).toBe(21);
		expect(state?.players[0].credits).toBe(1500);
		await expect(page.getByTestId("hud-message")).toContainText("Warped");
		expect(errors).toEqual([]);
	});

	test("Wormhole Beta (21) warps to 7 and pays the Earth grant", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 3, 4, "21"); // P0: 7 → 21
		await endTurn(page);
		await roll(page, 1, 6, 6, "12");
		await endTurn(page);
		await roll(page, 0, 1, 1, "23");
		await endTurn(page);
		await roll(page, 1, 4, 5, "7"); // P1: 12 + 9 = 21 → warps to 7, +200

		const state = await getState(page);
		expect(state?.players[1].position).toBe(7);
		expect(state?.players[1].credits).toBe(1700);
		expect(errors).toEqual([]);
	});

	test("Black Hole traps on landing; doubles escape frees and moves", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 4, 6, "10");
		await endTurn(page);
		await roll(page, 1, 2, 2, "4");
		await endTurn(page);
		await roll(page, 0, 2, 2, "14"); // trapped

		await expect(page.getByTestId("token-0")).toHaveAttribute("data-trapped", "true");
		await expect(page.getByTestId("hud-trapped-0")).toBeVisible();
		await expect(page.getByTestId("pay-fuel-button")).toBeVisible();

		await endTurn(page);
		await roll(page, 1, 1, 1, "6");
		await endTurn(page);
		await roll(page, 0, 3, 3, "20"); // doubles: 14 + 6 → 20, freed

		await expect(page.getByTestId("token-0")).toHaveAttribute("data-trapped", "false");
		const state = await getState(page);
		expect(state?.players[0].inBlackHole).toBe(false);
		expect(state?.players[0].credits).toBe(1500); // no fuel spent
		expect(errors).toEqual([]);
	});

	test("paying fuel frees the trapped ship and costs credits", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 4, 6, "10");
		await endTurn(page);
		await roll(page, 1, 2, 2, "4");
		await endTurn(page);
		await roll(page, 0, 2, 2, "14"); // trapped
		await endTurn(page);
		await roll(page, 1, 1, 1, "6");
		await endTurn(page);

		// On the trapped pilot's next turn (before rolling), pay fuel to break free.
		await expect(page.getByTestId("pay-fuel-button")).toBeVisible();
		await page.getByTestId("pay-fuel-button").click();
		await expect(page.getByTestId("token-0")).toHaveAttribute("data-trapped", "false");

		const state = await getState(page);
		expect(state?.players[0].inBlackHole).toBe(false);
		expect(state?.players[0].credits).toBe(1400);

		// Freed pilots roll and move normally on the same turn.
		await roll(page, 0, 2, 3, "19");
		expect(errors).toEqual([]);
	});

	test("auto-pay fires on the third trapped turn", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);

		await roll(page, 0, 4, 6, "10");
		await endTurn(page);
		await roll(page, 1, 2, 2, "4");
		await endTurn(page);
		await roll(page, 0, 2, 2, "14"); // P0 trapped
		await endTurn(page);
		await roll(page, 1, 1, 1, "6"); // P1 moves while P0 is held
		await endTurn(page);

		// Trapped turn 1 (non-doubles): the ship holds, the counter advances.
		await roll(page, 0, 1, 2, "14");
		expect((await getState(page))?.players[0].blackHoleTurns).toBe(1);
		await endTurn(page);
		await roll(page, 1, 2, 2, "10"); // P1: 6 → 10
		await endTurn(page);

		// Trapped turn 2: still held.
		await roll(page, 0, 2, 1, "14");
		expect((await getState(page))?.players[0].blackHoleTurns).toBe(2);
		await endTurn(page);
		await roll(page, 1, 1, 1, "12"); // P1: 10 → 12
		await endTurn(page);

		// Third trapped turn: auto-pay fuel, ship stays on 14, freed.
		await roll(page, 0, 3, 2, "14");
		await expect(page.getByTestId("token-0")).toHaveAttribute("data-trapped", "false");

		const state = await getState(page);
		expect(state?.players[0].inBlackHole).toBe(false);
		expect(state?.players[0].credits).toBe(1400);
		expect(state?.players[0].position).toBe(14);
		expect(errors).toEqual([]);
	});

	test("three-player rotation cycles through every pilot", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 3);

		for (const player of [0, 1, 2]) {
			await expect(page.getByTestId(`hud-player-${player}`)).toHaveAttribute("data-active", "true");
			// Every pilot starts on Earth: [1,1] lands each on space 2.
			await roll(page, player, 1, 1, "2");
			await endTurn(page);
		}
		await expect(page.getByTestId("hud-player-0")).toHaveAttribute("data-active", "true");
		expect(errors).toEqual([]);
	});
});
