import { expect, test } from "@playwright/test";

test("app shell renders without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	await expect(page.getByText(/MISSION BRIEFING/i).first()).toBeVisible();
	await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
	expect(errors).toEqual([]);
});
