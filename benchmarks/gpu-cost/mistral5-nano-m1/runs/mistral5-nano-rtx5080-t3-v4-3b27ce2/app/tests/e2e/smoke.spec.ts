import { expect, test } from "@playwright/test";

test("Setup is the first screen and Launch enters the playable board", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
	await page.getByRole("button", { name: "4 PILOTS", exact: true }).click();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator(".board-stage")).toBeVisible();
	await expect(page.locator('[data-space="0"]')).toBeVisible();
	await expect(page.locator("[data-ship]")).toHaveCount(4);
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
	await expect(page.locator(".dice-tray")).toHaveAttribute("data-dice", "pending");
	await expect(page.locator(".tray-status")).toHaveText("AWAITING ROLL");
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2))
		.toBe(true);
	expect(errors).toEqual([]);
});
