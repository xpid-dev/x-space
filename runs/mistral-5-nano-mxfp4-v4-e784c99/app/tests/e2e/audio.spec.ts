import { expect, type Page, test } from "@playwright/test";

async function launch(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?e2e=1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

test("mute is persistent and survives a save/resume reload", async ({ page }) => {
	await launch(page);
	const toggle = page.locator("[data-mute-toggle]");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	expect(await page.evaluate(() => localStorage.getItem("space-monopoly.muted"))).toBe("true");
	await page.reload();
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("[data-mute-toggle]")).toHaveAttribute("aria-pressed", "true");
	await page.locator("[data-mute-toggle]").click();
	await expect(page.locator("[data-mute-toggle]")).toHaveAttribute("aria-pressed", "false");
	expect(await page.evaluate(() => localStorage.getItem("space-monopoly.muted"))).toBe("false");
});
