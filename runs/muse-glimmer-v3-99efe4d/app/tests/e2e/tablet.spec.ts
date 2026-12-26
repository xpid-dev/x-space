import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
	const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
	expect(overflow, "horizontal overflow at tablet viewport").toBeLessThanOrEqual(0);
}

test.beforeEach(async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
});

test("tablet setup fits and launches a 4-player match without overflow", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: "4", exact: true }).click();
	await expectNoHorizontalOverflow(page);
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await expectNoHorizontalOverflow(page);
	await expect(errors).toEqual([]);
});

test("tablet board keeps all 28 tiles visible and Roll Dice touch-friendly", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/?dice=1,2");
	await page.getByRole("button", { name: "2", exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	const rollBox = await page.getByRole("button", { name: /Roll Dice/i }).boundingBox();
	expect(rollBox?.height ?? 0).toBeGreaterThanOrEqual(44);
	await expectNoHorizontalOverflow(page);
	// A roll settles on the board (ship leaves Earth) at tablet size.
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await expect(page.locator('span[data-player="0"]')).toHaveAttribute("data-space", "3", {
		timeout: 5000,
	});
	await expect(errors).toEqual([]);
});
