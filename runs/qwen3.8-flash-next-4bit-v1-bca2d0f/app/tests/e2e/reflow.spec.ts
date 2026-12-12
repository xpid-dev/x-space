import { expect, test } from "@playwright/test";

/**
 * Narrow-screen reflow: below a 64 rem window the command deck must drop out of
 * the board centre and reflow into the band under the ring, still working and
 * still error-free.
 */

test.describe("narrow-screen reflow", () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test("the command deck reflows into a band under the board", async ({ page }) => {
		const errors: string[] = [];
		page.on("pageerror", (error) => errors.push(error.message));
		page.on("console", (message) => {
			if (message.type() === "error") errors.push(message.text());
		});

		await page.addInitScript(() => {
			window.sessionStorage.setItem(
				"space-monopoly:session",
				JSON.stringify({ script: [6, 6, 6, 6, 6, 6, 6, 6] }),
			);
		});
		await page.goto("/");

		await expect(page.locator("[data-tile]")).toHaveCount(28);
		// The board ring keeps its full 28-space layout…
		await expect(page.locator(".board")).toBeVisible();
		// …and exactly one command deck exists — in the band below the board,
		// never inside the (now unoccupied) board centre.
		await expect(page.locator(".hud-area [data-testid='command-deck']")).toBeVisible();
		await expect(
			page.locator("[data-testid='center-hud'] [data-testid='command-deck']"),
		).toHaveCount(0);
		await expect(page.locator("[data-testid='command-deck']")).toHaveCount(1);

		// The reflowed deck is still fully playable (roll, hand over, roll again).
		await page.locator('[data-action="roll"]').click();
		await page.locator('[data-action="end-turn"]').click();
		await expect(page.locator('[data-action="roll"]')).toBeVisible();
		await page.locator('[data-action="roll"]').click();
		await page.locator('[data-action="end-turn"]').click();

		expect(errors).toEqual([]);
	});
});
