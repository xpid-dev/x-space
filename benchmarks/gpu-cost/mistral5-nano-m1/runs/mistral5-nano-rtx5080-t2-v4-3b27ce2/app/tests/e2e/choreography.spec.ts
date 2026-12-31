import { expect, test } from "@playwright/test";

test("normal motion stages the 3D dice and flight before reporting a settled token", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	await page.goto("/?test=1");
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
	await expect.poll(() => page.evaluate(() => Boolean(window.__spaceMonopolyTest))).toBe(true);
	await page.evaluate(() => window.__spaceMonopolyTest?.setScenario({ position: 0 }));
	await page.evaluate(() => window.__spaceMonopolyTest?.queueDice(1, 2));
	await page.getByRole("button", { name: "ROLL DICE" }).click();

	const tray = page.locator(".dice-tray");
	await expect(tray).toHaveAttribute("data-tumbling", "true");
	const flight = page.locator(".flight-token");
	await expect(flight).toBeVisible();
	await expect(flight).toHaveAttribute("data-settled", "false");
	await expect(page.locator('[data-player-id="0"][data-settled="true"]')).toHaveAttribute(
		"data-position",
		"3",
	);
	await expect(tray).toHaveAttribute("data-tumbling", "false");
	expect(errors).toEqual([]);
});
