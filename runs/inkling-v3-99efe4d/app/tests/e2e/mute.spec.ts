import { expect, test } from "@playwright/test";
import { collectErrors, startGame } from "./helpers";

/**
 * Milestone 4 — persistent Mute/Unmute toggle.
 *
 * The toggle flips aria-pressed, writes the localStorage flag, and survives
 * reloads. The toggle is visible on the Setup screen and on the playing board.
 */

test("mute toggle flips state and persists across reload", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");
	const toggle = page.getByTestId("mute-toggle").first();
	await expect(toggle).toBeVisible();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");

	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await expect
		.poll(async () => page.evaluate(() => localStorage.getItem("space-monopoly:mute")))
		.toBe("1");

	// Persists across reload.
	await page.reload();
	await expect(page.getByTestId("mute-toggle").first()).toHaveAttribute("aria-pressed", "true");

	// Toggling back clears the flag.
	await page.getByTestId("mute-toggle").first().click();
	await expect(page.getByTestId("mute-toggle").first()).toHaveAttribute("aria-pressed", "false");
	await expect
		.poll(async () => page.evaluate(() => localStorage.getItem("space-monopoly:mute")))
		.toBeNull();

	expect(errors.pageErrors).toEqual([]);
});

test("mute toggle is reachable from the playing board", async ({ page }) => {
	await startGame(page, 42, 2);
	const toggle = page.getByTestId("mute-toggle").first();
	await expect(toggle).toBeVisible();
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	// Clean up so later checks see the default state.
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
});
