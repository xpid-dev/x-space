import { expect, type Page, test } from "@playwright/test";
import { endTurn, trackErrors } from "./helpers";

/**
 * Audio E2E (Milestone 4): the HUD mute toggle flips synthesized SFX on/off,
 * the preference persists in localStorage across reloads, and playing sounds
 * never raises page or console errors.
 */

const MUTE_KEY = "x-space/mute/v1";

async function launch(page: Page): Promise<void> {
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("mute toggle flips, persists, and survives reload", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);

	const mute = page.getByTestId("mute");
	await expect(mute).toBeVisible();
	await expect(mute).toHaveAttribute("aria-label", "Mute sound effects");

	await mute.click();
	await expect(mute).toHaveAttribute("aria-label", "Unmute sound effects");
	expect(await page.evaluate((key) => localStorage.getItem(key), MUTE_KEY)).toBe("1");

	// Reload: the flag is read back at module init, so the resume shows muted.
	await page.reload();
	await page.getByTestId("resume").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(mute).toHaveAttribute("aria-label", "Unmute sound effects");

	// Unmute again restores sound and the flag.
	await mute.click();
	await expect(mute).toHaveAttribute("aria-label", "Mute sound effects");
	expect(await page.evaluate((key) => localStorage.getItem(key), MUTE_KEY)).toBe("0");
	expect(errors).toEqual([]);
});

test("sounds play during a turn without any page or console errors", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);

	// Roll (dice + step SFX), resolve the landing, end the turn. Sound is
	// unmuted by default; a failed AudioContext must stay silent, not loud.
	await page.getByTestId("roll").click();
	await expect(page.locator('[data-testid="buy-dialog"][data-state="open"]')).toBeVisible();
	await page.getByTestId("pass").click();
	await endTurn(page);

	// The mute button remains functional after sounds have played.
	await page.getByTestId("mute").click();
	await expect(page.getByTestId("mute")).toHaveAttribute("aria-label", "Unmute sound effects");
	expect(errors).toEqual([]);
});
