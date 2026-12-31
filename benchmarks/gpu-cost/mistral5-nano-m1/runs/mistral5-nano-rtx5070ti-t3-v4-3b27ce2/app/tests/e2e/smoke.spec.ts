import { expect, test } from "@playwright/test";

test("app shell renders without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	expect(errors).toEqual([]);
});
