import { expect, type Page, test } from "@playwright/test";

async function openPurchase(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.waitForFunction(() => Boolean(window.__spaceMonopolyE2E));
	await page.evaluate(() => window.__spaceMonopolyE2E?.queueDice([[1, 1]]));
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-action-dialog][data-resolution="purchase"]')).toBeVisible();
	await page.getByRole("button", { name: "PASS", exact: true }).click();
	const auction = page.locator('[data-action-dialog][data-resolution="auction"]');
	await expect(auction).toBeVisible();
	await auction
		.locator("[data-decision-handoff]")
		.getByRole("button", { name: "Dismiss turn handoff" })
		.click();
	await auction.getByRole("button", { name: "DROP OUT", exact: true }).click();
	await expect(page.locator("[data-action-dialog]")).toHaveCount(0);
}

test("every sector has a keyboard-operable inspector and Escape restores tile focus", async ({
	page,
}) => {
	await openPurchase(page);
	const triggers = page.locator("[data-inspector-trigger]");
	await expect(triggers).toHaveCount(28);
	const trigger = page.locator('[data-inspector-trigger="2"]');
	await trigger.focus();
	await page.keyboard.press("Enter");
	const content = page.locator('[data-inspector-content="2"]');
	await expect(content).toBeVisible();
	await expect(content).toHaveAttribute("data-inspector-kind", "property");
	await expect(content).toContainText("LIVE RENT");
	await expect(content.locator("[data-inspector-rent-table] tbody tr")).toHaveCount(5);
	await expect(content.locator("[data-inspector-bonus]")).toContainText("COLOR PAIR");
	await expect(content.locator("[data-inspector-upgrade]")).toHaveText("30 CR");
	await expect(content.locator("[data-inspector-mortgage]")).toHaveText("+30 CR");
	await page.keyboard.press("Escape");
	await expect(content).toHaveCount(0);
	await expect(trigger).toBeFocused();
});

test("pointer inspection is non-modal and retains the canonical tile", async ({ page }) => {
	await openPurchase(page);
	const tile = page.locator('article[data-space="2"]');
	await expect(tile).toBeVisible();
	await page.locator('[data-inspector-trigger="2"]').click();
	await expect(page.locator('[data-inspector-content="2"]')).toBeVisible();
	await expect(page.locator("[data-action-dialog]")).toHaveCount(0);
	await expect(tile).toHaveAttribute("data-space", "2");
});
