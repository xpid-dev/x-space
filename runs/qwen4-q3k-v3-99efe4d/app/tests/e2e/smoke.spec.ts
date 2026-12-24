import { expect, test } from "@playwright/test";

/**
 * App-shell smoke: the Setup screen is the app's first screen (no path skips
 * it), launching a match docks the chosen ships at Earth, the full 28-tile
 * ring renders, and nothing overflows horizontally or logs console errors.
 * Runs at desktop and mobile viewports via the Playwright projects.
 */
test("setup is the first screen and launches a match", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");

	// Setup first; the board does not exist yet.
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);

	// Choose crew size, then launch — the only path to the board.
	await page.getByTestId("count-3").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// All 28 tiles render, and exactly 3 ships dock at Earth (space 0).
	await expect(page.locator("[data-tile]")).toHaveCount(28);
	for (const id of [0, 1, 2]) {
		await expect(page.locator(`[data-player="${id}"]`)).toHaveAttribute("data-space", "0");
	}
	await expect(page.locator('[data-player="3"]')).toHaveCount(0);

	// Zero horizontal overflow at this viewport.
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth + 2,
	);
	expect(overflow).toBe(false);

	// Quitting returns to the Setup screen.
	await page.getByTestId("quit").click();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);

	expect(errors).toEqual([]);
});
