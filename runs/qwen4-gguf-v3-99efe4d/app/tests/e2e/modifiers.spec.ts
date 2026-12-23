/**
 * Milestone 3 Hostile Takeover E2E: the 2× buyout of an enemy's un-upgraded
 * planet, the decline → pay-rent fallback, and the affordability gate.
 */
import { expect, type Page, test } from "@playwright/test";
import { collectErrors, getDialog, injectDice, setCredits, setOwner, setPosition } from "./support";

/** Launches a 2-player match with Hostile Takeover on and P1 holding Mars. */
async function stageTakeover(page: Page): Promise<void> {
	await page.goto("/");
	await page.getByTestId("crew-2").click();
	await page.getByTestId("modifier-hostile-takeover").click();
	await page.getByTestId("launch-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await setOwner(page, 5, 1); // P1 (Orion) owns Mars (140₡, rent 14)
	await setPosition(page, 0, 3); // P0 (Nova) one space behind
}

test.describe("hostile takeover", () => {
	test("seizing an enemy planet flips ownership at 2× the base price", async ({ page }) => {
		const errors = collectErrors(page);
		await stageTakeover(page);

		await injectDice(page, 1, 1); // 3 → 5
		await page.getByTestId("roll-button").click();
		expect(await getDialog(page)).toBe("takeover");
		await expect(page.getByTestId("takeover-dialog")).toBeVisible();
		await expect(page.getByTestId("takeover-dialog-title")).toContainText("Mars");
		await expect(page.getByTestId("takeover-price")).toContainText("280");
		await expect(page.getByTestId("takeover-dialog")).toContainText("Orion");

		await page.getByTestId("takeover-button").click();

		// Settled: ownership flipped, 280₡ moved to the seller, turn ready.
		await expect(page.locator('[data-tile-index="5"]')).toHaveAttribute("data-owner", "0");
		await expect(page.getByTestId("hud-credits-0")).toContainText("1,220");
		await expect(page.getByTestId("hud-credits-1")).toContainText("1,780");
		await expect(page.getByTestId("end-turn-button")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("declining falls back to paying the rent", async ({ page }) => {
		const errors = collectErrors(page);
		await stageTakeover(page);
		await setCredits(page, 0, 1000);

		await injectDice(page, 1, 1);
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("takeover-button")).toBeEnabled();
		await page.getByTestId("takeover-rent-button").click();

		// Rent paid (14₡ base, no pair bonus); ownership unchanged.
		await expect(page.locator('[data-tile-index="5"]')).toHaveAttribute("data-owner", "1");
		await expect(page.getByTestId("hud-credits-0")).toContainText("986");
		await expect(page.getByTestId("hud-credits-1")).toContainText("1,514");
		await expect(page.getByTestId("end-turn-button")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("seize is disabled when the buyer cannot afford 2×", async ({ page }) => {
		const errors = collectErrors(page);
		await stageTakeover(page);
		await setCredits(page, 0, 100);

		await injectDice(page, 1, 1);
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("takeover-button")).toBeDisabled();
		await expect(page.getByTestId("takeover-dialog")).toContainText("INSUFFICIENT");

		// The only live option is the rent fallback.
		await page.getByTestId("takeover-rent-button").click();
		await expect(page.getByTestId("hud-credits-0")).toContainText("86");
		expect(errors).toEqual([]);
	});

	test("galaxies are immune — even with the modifier on, they stay rent spaces", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await stageTakeover(page);
		// P1 holds Andromeda (a galaxy); takeover is planets-only territory.
		await page.evaluate(() => {
			window.__spaceMonopoly?.setOwner(3, 1);
			window.__spaceMonopoly?.setPosition(0, 1);
		});
		await injectDice(page, 1, 1); // 1 → 3
		await page.getByTestId("roll-button").click();
		// Rent is automatic — no takeover dialog, straight transfer.
		expect(await getDialog(page)).toBeNull();
		const state = await page.evaluate(() => window.__spaceMonopoly?.getState() ?? null);
		expect(state?.players[0].credits).toBe(1500 - 25); // one galaxy controlled
		expect(state?.players[1].credits).toBe(1500 + 25);
		expect(errors).toEqual([]);
	});
});
