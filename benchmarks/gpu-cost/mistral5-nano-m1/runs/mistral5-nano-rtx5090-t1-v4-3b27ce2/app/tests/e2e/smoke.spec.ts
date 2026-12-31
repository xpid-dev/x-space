import { expect, test } from "@playwright/test";

test("Setup is the first screen and Launch enters the board without errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE\s+MONOPOLY/ })).toBeVisible();
	await expect(page.getByRole("button", { name: /2 PLAYERS/ })).toBeVisible();
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.locator(".board-screen")).toBeVisible();
	await expect(page.locator('[data-space-index="0"]')).toBeVisible();
	await expect(page.locator('[data-space-index="27"]')).toBeVisible();
	expect(errors).toEqual([]);
});
