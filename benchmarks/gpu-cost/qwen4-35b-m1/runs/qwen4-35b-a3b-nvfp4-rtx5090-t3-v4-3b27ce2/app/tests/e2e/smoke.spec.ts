import { expect, test } from "@playwright/test";

test("app shell renders the Setup screen without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	await expect(page.getByRole("heading", { name: /space monopoly/i })).toBeVisible();
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	expect(errors).toEqual([]);
});
