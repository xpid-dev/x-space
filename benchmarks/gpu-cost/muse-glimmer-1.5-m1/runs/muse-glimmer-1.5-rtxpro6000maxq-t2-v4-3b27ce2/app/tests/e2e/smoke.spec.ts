import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-gpu"] } });

test("app shell renders without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	expect(errors).toEqual([]);
});
