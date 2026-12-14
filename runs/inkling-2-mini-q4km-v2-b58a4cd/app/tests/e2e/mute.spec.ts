/**
 * Milestone 4 E2E — the persistent mute toggle in the HUD header.
 */
import { expect, test } from "@playwright/test";
import { launchNewMatch, waitForSeam } from "./seam-helper";

test.describe("mute toggle", () => {
	test("toggles sound, persists the choice, and survives reload", async ({ page }) => {
		await launchNewMatch(page, 2);

		const toggle = page.getByTestId("mute-toggle");
		await expect(toggle).toBeVisible();
		await expect(toggle).toContainText("Sound");

		await toggle.click();
		await expect(toggle).toContainText("Muted");

		// Persisted to localStorage.
		const stored = await page.evaluate(() => window.localStorage.getItem("space-monopoly:muted"));
		expect(stored).toBe("1");

		// Reload (the saved match offers Resume → resume it).
		await page.reload();
		await expect(page.getByTestId("resume-dialog")).toBeVisible();
		await page.getByTestId("resume-game-button").click();
		await waitForSeam(page);

		// Muted survives the reload.
		await expect(page.getByTestId("mute-toggle")).toContainText("Muted");

		// Toggle back on for the next session.
		await page.getByTestId("mute-toggle").click();
		await expect(page.getByTestId("mute-toggle")).toContainText("Sound");

		const back = await page.evaluate(() => window.localStorage.getItem("space-monopoly:muted"));
		expect(back).toBe("0");
	});
});
