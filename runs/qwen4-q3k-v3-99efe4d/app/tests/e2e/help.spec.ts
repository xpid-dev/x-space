import { expect, test } from "@playwright/test";
import {
	PRESSURE_GROWTH,
	PRESSURE_START_ROUND,
	pressureMultiplier,
} from "../../src/lib/engine/economy";
import { settleAuction, trackErrors } from "./helpers";

/**
 * Help screen E2E (Milestone 3): reachable from the Setup screen and the board
 * HUD, copy matches the implemented rules, and opening/closing mid-match never
 * disturbs the active turn.
 */

test("the manual explains the game from the setup screen", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await page.getByTestId("help").click();

	const help = page.getByTestId("help");
	await expect(help).toBeVisible();
	await expect(help).toContainText(/How to Play/i);
	await expect(help).toContainText(/Objective/i);
	await expect(help).toContainText(/Turn Structure/i);
	await expect(help).toContainText(/Special Spaces/i);
	await expect(help).toContainText(/Economy & Upgrades/i);
	await expect(help).toContainText(/Card Decks/i);
	await expect(help).toContainText(/Escape Thrusters/i);
	await expect(help).toContainText(/Fast-Pace Modifiers/i);
	await expect(help).toContainText(/Hostile Takeover/i);
	await expect(help).toContainText(/Controls/i);

	await page.getByTestId("help-back").click();
	await expect(page.getByTestId("setup")).toBeVisible();
	expect(errors).toEqual([]);
});

test("Help opens from the HUD mid-match and the turn state is intact afterwards", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=1,1");
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// P0 rolls [1,1] → Venus (unclaimed) → Pass → hand the turn to P1.
	// Milestone 7: the pass opens an auction — settle it (both drops → unowned).
	await page.getByTestId("roll").click();
	await page.getByTestId("pass").click();
	await settleAuction(page);
	await page.getByTestId("end-turn").click();
	await expect(page.locator(".hud-player-name")).toHaveText("Player 2");

	// Open Help from the HUD, then return — the match is untouched.
	await page.getByTestId("help").click();
	await expect(page.getByTestId("help")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);
	await page.getByTestId("help-back").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// P1's turn is still pending: Roll available, and the dice display is reset
	// (endTurn clears it). P0 passed on Venus, so it rests at space 2; P1 never
	// moved.
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-space", "2");
	await expect(page.locator('[data-player="1"]')).toHaveAttribute("data-space", "0");
	await expect(page.getByTestId("dice-sum")).toHaveText("—");
	await expect(page.getByTestId("roll")).toBeVisible();
	await expect(page.locator(".hud-player-name")).toHaveText("Player 2");
	expect(errors).toEqual([]);
});

test("the manual documents Sector Pressure exactly as the engine computes it", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await page.getByTestId("help").click();

	// REV-2 regression (M4 round 1): the copy used to hard-code a wrong example
	// ("round 12 rents are ×1.5625" — pressureMultiplier(12) is ×1.953). It now
	// renders from the engine constants, and the expectation below is derived
	// from the engine itself, so the manual cannot drift from the game again.
	const expected = `×${pressureMultiplier(12).toFixed(2)}`;
	const help = page.getByTestId("help");
	await expect(help).toContainText(`from round ${PRESSURE_START_ROUND}`);
	await expect(help).toContainText(`×${PRESSURE_GROWTH} every round`);
	await expect(help).toContainText(`(so round 12 rents are ${expected})`);
	await expect(help).not.toContainText("×1.5625");

	await page.getByTestId("help-back").click();
	expect(errors).toEqual([]);
});
