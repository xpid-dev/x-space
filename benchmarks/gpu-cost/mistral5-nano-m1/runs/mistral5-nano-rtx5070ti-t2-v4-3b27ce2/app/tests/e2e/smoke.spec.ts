import { expect, test } from "@playwright/test";

test("Setup is the first screen and launches a clean board", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	const launch = page.getByRole("button", { name: "LAUNCH MISSION" });
	await expect(launch).toBeVisible();
	await expect(launch).toBeInViewport();
	await expect(page.locator(".game-screen")).toHaveCount(0);
	await launch.click();
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
	await expect(page.locator(".space-tile")).toHaveCount(28);
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "settled");
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2))
		.toBe(true);
	expect(errors).toEqual([]);
});
