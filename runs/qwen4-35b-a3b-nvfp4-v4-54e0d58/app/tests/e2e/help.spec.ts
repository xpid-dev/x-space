import { expect, test } from "@playwright/test";
import { boot, queueDice, roll, startMatch, trackErrors } from "./helpers";

/**
 * Milestone 3 Help screen E2E: reachable from Setup and the board HUD, lists
 * every implemented card (generated from the engine registry), closes via
 * button/Esc/backdrop, and never disrupts an in-flight turn.
 */

test.describe("help", () => {
	test("setup opens help with the full rulebook and closes back to setup", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);

		await page.getByRole("button", { name: "How to Play" }).click();
		const help = page.getByTestId("help-screen");
		await expect(help).toBeVisible();
		await expect(help).toContainText("Objective");
		await expect(help).toContainText("Your Turn");
		await expect(help).toContainText("Special Spaces");
		await expect(help).toContainText("Fast-Pace Modifiers");
		// M7 sections: auctions and trading are part of the rulebook.
		await expect(help).toContainText("Orbital Auctions");
		await expect(help).toContainText("Trading");
		// Every card of both decks is listed (14 + 14, engine-generated).
		await expect(help.locator(".help-card")).toHaveCount(28);
		await expect(help).toContainText("Gravity Surge");
		await expect(help).toContainText("Mining Dividend");
		await expect(help).toContainText("Escape Thrusters");

		// Esc closes; the setup screen is untouched underneath.
		await page.keyboard.press("Escape");
		await expect(help).toBeHidden();
		await expect(page.getByRole("button", { name: "Start Match" })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("backdrop click and the close button also dismiss help", async ({ page }) => {
		await boot(page);
		await page.getByRole("button", { name: "How to Play" }).click();
		const help = page.getByTestId("help-screen");
		await expect(help).toBeVisible();
		// Click the backdrop area (top-left corner is outside the panel).
		await help.click({ position: { x: 8, y: 8 } });
		await expect(help).toBeHidden();

		await page.getByRole("button", { name: "How to Play" }).click();
		await expect(help).toBeVisible();
		await page.getByRole("button", { name: "Close help" }).click();
		await expect(help).toBeHidden();
	});

	test("the board HUD opens help mid-turn without disrupting the turn", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]); // → Venus, unowned

		await roll(page); // Pass → auction drops out; End Turn is up.
		await page.getByTestId("hud-help").click();
		const help = page.getByTestId("help-screen");
		await expect(help).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(help).toBeHidden();

		// The turn is exactly where it was: End Turn still resolves it.
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		await page.getByRole("button", { name: "End Turn" }).click();
		await expect(page.locator(".hud-pilot-name")).toHaveText("Orion");
		await expect(page.locator(".tile")).toHaveCount(28);
		expect(errors).toEqual([]);
	});
});
