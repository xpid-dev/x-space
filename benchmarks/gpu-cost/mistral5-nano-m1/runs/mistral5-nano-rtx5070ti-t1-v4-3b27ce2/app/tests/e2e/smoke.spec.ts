import { expect, test } from "@playwright/test";
import { watchErrors } from "./helpers";

for (const count of [2, 3, 4] as const) {
	test(`setup is first and launches a ${count}-player mission`, async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/");
		await expect(page.locator('[data-testid="setup-screen"]')).toBeVisible();
		await expect(page.locator('[data-testid="game-screen"]')).toHaveCount(0);
		await page.getByRole("button", { name: `${count} Players`, exact: true }).click();
		await page.getByRole("button", { name: /Launch Mission/ }).click();
		await expect(page.locator('[data-testid="game-screen"]')).toBeVisible();
		await expect(page.locator('[data-testid^="space-"]')).toHaveCount(28);
		await expect(page.locator('[data-testid^="fleet-"]')).toHaveCount(count);
		await expect(page.locator('[data-testid="space-0"]')).toHaveAttribute(
			"data-player-count",
			String(count),
		);
		await expect(page.locator('[data-testid="space-0"] [data-testid^="ship-"]')).toHaveCount(count);
		const hasHorizontalOverflow = await page.evaluate(
			() => document.documentElement.scrollWidth > window.innerWidth + 1,
		);
		expect(hasHorizontalOverflow).toBe(false);
		expect(errors).toEqual([]);
	});
}
