import { expect, test } from "@playwright/test";

test("Setup is the first screen and the shell has no console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await expect(page.getByRole("button", { name: /Launch Mission/ })).toBeVisible();
	await expect(page.locator('[data-screen="board"]')).toHaveCount(0);
	expect(errors).toEqual([]);
});
