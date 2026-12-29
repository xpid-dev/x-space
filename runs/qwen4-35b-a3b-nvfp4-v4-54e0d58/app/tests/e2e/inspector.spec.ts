import { expect, type Page, test } from "@playwright/test";
import {
	boot,
	queueDice,
	seamState,
	setCredits,
	setOwnership,
	startMatch,
	takeTurn,
	trackErrors,
} from "./helpers";

/**
 * Milestone 4 Property Inspector E2E: clicking a tile opens the rent table +
 * owner without disturbing the turn; Escape dismisses; another tile re-anchors
 * the panel; a mortgaged estate can be redeemed from the panel. Board facts:
 * Mercury(1) 60 cr, tiers [6,18,36,48,60] → mortgage 30, redeem ceil(33) = 33.
 * Runs at desktop AND mobile.
 */

const panel = (page: Page) => page.locator("[data-testid='tile-inspector']");

test.describe("property inspector", () => {
	test("opens on tile click with rent table + owner; the turn is untouched", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setOwnership(page, "p1", [{ index: 1, outposts: 1 }]);
		const before = await seamState(page);

		await page.locator('[data-space="1"]').click();
		await expect(panel(page)).toBeVisible();
		await expect(panel(page)).toContainText("Mercury");
		await expect(panel(page)).toContainText("Nova"); // owner
		// Rent table tiers, current tier value, and live rent (1 outpost = 18).
		await expect(panel(page).getByText("Base rent")).toBeVisible();
		await expect(panel(page).getByText("1 outpost")).toBeVisible();
		await expect(panel(page)).toContainText("18 cr");
		await expect(panel(page)).toContainText("Current rent:");

		// Inspecting never mutates the match.
		const after = await seamState(page);
		expect(after).toEqual(before);
		expect(errors).toEqual([]);
	});

	test("Escape dismisses; clicking another tile re-anchors the panel", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await page.locator('[data-space="1"]').click();
		await expect(panel(page)).toBeVisible();

		await page.keyboard.press("Escape");
		await expect(panel(page)).toHaveCount(0);

		await page.locator('[data-space="2"]').click();
		await expect(panel(page)).toContainText("Venus");
	});

	test("redeems a mortgage from the panel: rent resumes, credits drop by cost", async ({
		page,
	}) => {
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 1000);
		await setOwnership(page, "p1", [{ index: 1, mortgaged: true }]);

		await page.locator('[data-space="1"]').click();
		const redeem = panel(page).locator("[data-testid='redeem-mortgage']");
		await expect(redeem).toBeVisible();
		await expect(redeem).toContainText("33 cr"); // 30 mortgage + 10% interest
		await redeem.click();

		// Mortgage lifted: the button is gone and the estate is clean.
		await expect(redeem).toHaveCount(0);
		const state = await seamState(page);
		expect(state?.ownership["1"]?.mortgaged).toBe(false);
		expect(state?.players.find((p) => p.id === "p1")?.credits).toBe(967);
	});

	test("inspecting mid-turn leaves the roll untouched", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		// Mid-turn (before rolling): inspect, dismiss, then play the turn.
		await page.locator('[data-space="1"]').click();
		await expect(panel(page)).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(panel(page)).toHaveCount(0);

		await queueDice(page, [[1, 2]]); // Nova 0 → 3 (galaxy: buy prompt → Pass)
		await takeTurn(page);
		const state = await seamState(page);
		expect(state?.players.find((p) => p.id === "p1")?.pos).toBe(3);
		expect(state?.currentPlayerIndex).toBe(1); // the turn passed to Orion
	});
});
