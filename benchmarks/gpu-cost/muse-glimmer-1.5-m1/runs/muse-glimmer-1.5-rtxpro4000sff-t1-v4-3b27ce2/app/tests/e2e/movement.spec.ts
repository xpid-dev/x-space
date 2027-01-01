import { expect, type Page, test } from "@playwright/test";

async function launch(page: Page): Promise<void> {
	await page.goto("/?test=1");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-choreography]")).toBeVisible();
}

async function queueDice(page: Page, dice: readonly (readonly [number, number])[]): Promise<void> {
	await page.evaluate((rolls) => {
		window.__XSPACE_TEST__?.setDiceQueue(rolls);
	}, dice);
}

async function rollAndSettle(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator('[data-choreography="settled"]')).toBeVisible();
}

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
}

test.describe("movement", () => {
	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
	});

	test("setup is the first screen and a roll moves the token", async ({ page }) => {
		const errors: string[] = [];
		page.on("pageerror", (err) => errors.push(err.message));
		page.on("console", (msg) => {
			if (msg.type() === "error") errors.push(msg.text());
		});
		await launch(page);
		await queueDice(page, [[1, 2]]);
		await rollAndSettle(page);
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "3");
		expect(errors).toEqual([]);
	});

	test("wrap-around returns to Earth", async ({ page }) => {
		await launch(page);
		await queueDice(page, [
			[6, 6],
			[1, 2],
			[6, 6],
			[1, 2],
			[2, 2],
		]);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "0");
	});

	test("wormholes warp both directions", async ({ page }) => {
		await launch(page);
		await queueDice(page, [[3, 4]]);
		await rollAndSettle(page);
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "21");

		await page.getByRole("button", { name: "New Game" }).click();
		await launch(page);
		await queueDice(page, [
			[6, 5],
			[1, 2],
			[5, 5],
		]);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "7");
	});

	test("black hole traps and doubles escape", async ({ page }) => {
		await launch(page);
		await queueDice(page, [
			[6, 6],
			[1, 2],
			[1, 1],
			[1, 2],
			[2, 2],
		]);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "14");
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "18");
	});

	test("paid escape frees the ship in place", async ({ page }) => {
		await launch(page);
		await queueDice(page, [
			[6, 6],
			[1, 2],
			[1, 1],
		]);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await rollAndSettle(page);
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "14");
		await endTurn(page);
		await rollAndSettle(page);
		await endTurn(page);
		await page.getByRole("button", { name: /PAY 50 CR/ }).click();
		await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "14");
		await expect(page.getByRole("button", { name: "END TURN" })).toBeEnabled();
	});

	test("layout has no horizontal overflow and a touch-sized CTA", async ({ page }) => {
		await launch(page);
		const metrics = await page.evaluate(() => ({
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth,
		}));
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
		await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
		const rollHeight = await page
			.getByRole("button", { name: "ROLL DICE" })
			.evaluate((el) => el.getBoundingClientRect().height);
		expect(rollHeight).toBeGreaterThanOrEqual(44);
	});
});

test("normal-motion roll settles via choreography", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await launch(page);
	await queueDice(page, [[1, 2]]);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator('[data-choreography="settled"]')).toBeVisible({ timeout: 5000 });
	await expect(page.locator('[data-testid="token-0"]')).toHaveAttribute("data-space", "3");
});
