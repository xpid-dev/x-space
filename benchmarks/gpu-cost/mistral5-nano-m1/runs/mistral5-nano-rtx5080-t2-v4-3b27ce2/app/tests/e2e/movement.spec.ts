import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

const errorsByPage = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	errorsByPage.set(page, errors);
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
});

test.afterEach(async ({ page }) => {
	expect(errorsByPage.get(page) ?? []).toEqual([]);
});

async function openGame(page: Page, playerCount: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/?test=1");
	await expect(page.getByRole("heading", { name: /SPACE/ })).toBeVisible();
	if (playerCount !== 2) {
		await page.getByRole("button", { name: `${playerCount} PILOTS` }).click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
	await expect.poll(() => page.evaluate(() => Boolean(window.__spaceMonopolyTest))).toBe(true);
}

async function setScenario(
	page: Page,
	position: number,
	options: { trapped?: boolean; turns?: number } = {},
): Promise<void> {
	await page.evaluate((scenario) => window.__spaceMonopolyTest?.setScenario(scenario), {
		position,
		inBlackHole: options.trapped ?? false,
		blackHoleTurns: options.turns ?? 0,
	});
	await expectToken(page, 0, position);
}

async function queueAndRoll(page: Page, ...dice: number[]): Promise<void> {
	await page.evaluate((values) => window.__spaceMonopolyTest?.queueDice(...values), dice);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
}

async function expectToken(page: Page, playerId: number, position: number): Promise<void> {
	const token = page.locator(`[data-player-id="${playerId}"][data-settled="true"]`);
	await expect(token).toBeVisible();
	await expect(token).toHaveAttribute("data-position", String(position));
}

test("Setup is the entry screen and Launch Mission enters the playable board", async ({ page }) => {
	await openGame(page);
	await expect(page.locator("[data-space-tile]")).toHaveCount(28);
	await expect(page.locator('[data-player-id][data-settled="true"]')).toHaveCount(2);
	await expectToken(page, 0, 0);
	await expectToken(page, 1, 0);
});

test("deterministic movement and wrap-around pay Earth once", async ({ page }) => {
	await openGame(page);
	await setScenario(page, 0);
	await queueAndRoll(page, 1, 2);
	await expectToken(page, 0, 3);

	await setScenario(page, 26);
	await queueAndRoll(page, 2, 2);
	await expectToken(page, 0, 2);
	await expect(page.locator(".credit-value")).toHaveText("1,700");
});

test("Wormhole Alpha warps to Beta without recursive warping", async ({ page }) => {
	await openGame(page);
	await setScenario(page, 5);
	await queueAndRoll(page, 1, 1);
	await expectToken(page, 0, 21);
	await expect(page.locator(".credit-value")).toHaveText("1,500");
});

test("Wormhole Beta warps to Alpha and awards the Earth flyby", async ({ page }) => {
	await openGame(page);
	await setScenario(page, 19);
	await queueAndRoll(page, 1, 1);
	await expectToken(page, 0, 7);
	await expect(page.locator(".credit-value")).toHaveText("1,700");
});

test("Black Hole landing traps the ship", async ({ page }) => {
	await openGame(page);
	await setScenario(page, 12);
	await queueAndRoll(page, 1, 1);
	await expectToken(page, 0, 14);
	await expect(page.getByText(/EVENT HORIZON/).first()).toBeVisible();
	await expect(page.getByRole("button", { name: "END TURN" })).toBeEnabled();
});

test("Black Hole doubles escape moves by the rolled distance", async ({ page }) => {
	await openGame(page);
	await setScenario(page, 14, { trapped: true, turns: 1 });
	await queueAndRoll(page, 3, 3);
	await expectToken(page, 0, 20);
	await expect(page.getByText(/CLEAR FLIGHT/).first()).toBeVisible();
});

test("Black Hole failed roll can be released with paid fuel", async ({ page }) => {
	await openGame(page);
	await setScenario(page, 14, { trapped: true });
	await queueAndRoll(page, 1, 2);
	await expectToken(page, 0, 14);
	const fuel = page.getByRole("button", { name: "PAY 50 CR FUEL" });
	await expect(fuel).toBeEnabled();
	await fuel.click();
	await expectToken(page, 0, 17);
	await expect(page.locator(".credit-value")).toHaveText("1,450");
});

test("four-player fleet rotates turns and preserves settled positions", async ({ page }) => {
	await openGame(page, 4);
	await expect(page.locator('[data-player-id][data-settled="true"]')).toHaveCount(4);
	await queueAndRoll(page, 1, 1);
	await expectToken(page, 0, 2);
	await page.getByRole("button", { name: "END TURN" }).click();
	await queueAndRoll(page, 2, 2);
	await expectToken(page, 1, 4);
	await expectToken(page, 0, 2);
});
