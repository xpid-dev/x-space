import { expect, test } from "@playwright/test";

async function watchErrors(page: import("@playwright/test").Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: import("@playwright/test").Page, dice: string): Promise<void> {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "0");
}

async function rollAndEnd(page: import("@playwright/test").Page): Promise<void> {
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-action="end-turn"]')).toBeEnabled();
	await page.locator('[data-action="end-turn"]').click();
	await expect(page.locator('[data-action="roll"]')).toBeEnabled();
}

test("setup is the first screen and launches into the board", async ({ page }) => {
	const errors = await watchErrors(page);
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await expect(page.locator('[data-action="roll"]')).toHaveCount(0);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator('[data-action="roll"]')).toBeVisible();
	expect(errors).toEqual([]);
});

test("dice roll moves the ship and warps via Wormhole Alpha", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "3,4");
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "21");
	expect(errors).toEqual([]);
});

test("wrap-around from sector 26 pays the Earth grant", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "6,6,1,1,6,6,1,1,1,1,1,1,2,2");
	await rollAndEnd(page); // p1 -> 12
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "12");
	await rollAndEnd(page); // p2 -> 2
	await rollAndEnd(page); // p1 -> 24
	await rollAndEnd(page); // p2 -> 4
	await rollAndEnd(page); // p1 -> 26
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "26");
	await rollAndEnd(page); // p2 -> 6
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "2");
	await expect(page.locator('li[data-standing-id="p1"]')).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 -> 7 and pays Earth", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "6,6,1,1,6,1,1,1,1,1");
	await rollAndEnd(page); // p1 -> 12
	await rollAndEnd(page); // p2 -> 2
	await rollAndEnd(page); // p1 -> 19
	await rollAndEnd(page); // p2 -> 4
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "7");
	await expect(page.locator('li[data-standing-id="p1"]')).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, then doubles escape moves the ship", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "6,6,1,1,1,1,1,1,3,3");
	await rollAndEnd(page); // p1 -> 12
	await rollAndEnd(page); // p2 -> 2
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "14");
	await page.locator('[data-action="end-turn"]').click();
	await expect(page.locator('[data-action="roll"]')).toBeEnabled();
	await rollAndEnd(page); // p2 -> 4
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "20");
	expect(errors).toEqual([]);
});

test("Black Hole paid escape frees the ship before rolling", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "6,6,1,1,1,1,1,1,1,2");
	await rollAndEnd(page); // p1 -> 12
	await rollAndEnd(page); // p2 -> 2
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "14");
	await page.locator('[data-action="end-turn"]').click();
	await expect(page.locator('[data-action="roll"]')).toBeEnabled();
	await rollAndEnd(page); // p2 -> 4
	await page.getByRole("button", { name: /PAY 50 CR/ }).click();
	await expect(page.locator('li[data-standing-id="p1"]')).toContainText("1,450 CR");
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-player-id="p1"]')).toHaveAttribute("data-position", "17");
	expect(errors).toEqual([]);
});

test("no horizontal overflow on the board", async ({ page }) => {
	await launch(page, "1,1");
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
