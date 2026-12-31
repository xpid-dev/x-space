import { expect, type Page, test } from "@playwright/test";

const errorLog = new WeakMap<Page, string[]>();

test.use({ reducedMotion: "reduce" });

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	errorLog.set(page, errors);
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
});

test.afterEach(async ({ page }) => {
	expect(errorLog.get(page) ?? []).toEqual([]);
});

async function launch(page: Page): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE\s+MONOPOLY/ })).toBeVisible();
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.locator(".board-screen")).toBeVisible();
	await expect(page.locator(".board-screen")).toHaveAttribute("data-motion", "settled");
}

async function stage(
	page: Page,
	input: {
		position: number;
		credits?: number;
		failedRolls?: number | null;
		currentPlayerIndex?: number;
	},
): Promise<void> {
	await page.evaluate((fixture) => window.__spaceMonopolyE2E?.stage(fixture), input);
}

async function roll(page: Page, first: number, second: number): Promise<void> {
	await page.evaluate(
		({ first: dieA, second: dieB }) =>
			window.__spaceMonopolyE2E?.queueDice({
				first: dieA,
				second: dieB,
				total: dieA + dieB,
				doubles: dieA === dieB,
			}),
		{ first, second },
	);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator(".board-screen")).toHaveAttribute("data-motion", "settled");
}

async function expectToken(page: Page, position: number): Promise<void> {
	await expect(
		page.locator(`[data-space-index="${position}"] [data-player-id="player-1"]`),
	).toBeVisible();
	await expect(page.locator(`[data-player-id="player-1"]`)).toHaveAttribute(
		"data-position",
		String(position),
	);
}

test("wrap-around crosses Earth and credits the mission grant", async ({ page }) => {
	await launch(page);
	await stage(page, { position: 26 });
	await roll(page, 1, 3);
	await expectToken(page, 2);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700 CR");
});

test("Wormhole Alpha warps once to Beta", async ({ page }) => {
	await launch(page);
	await stage(page, { position: 5 });
	await roll(page, 1, 1);
	await expectToken(page, 21);
	await expect(page.locator(".dispatch-log")).toContainText("WARPED VIA SECTOR 7 → 21");
});

test("Wormhole Beta warps to Alpha and collects Earth", async ({ page }) => {
	await launch(page);
	await stage(page, { position: 19 });
	await roll(page, 1, 1);
	await expectToken(page, 7);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,700 CR");
});

test("Black Hole capture and doubles release settle on the board", async ({ page }) => {
	await launch(page);
	await stage(page, { position: 12 });
	await roll(page, 1, 1);
	await expectToken(page, 14);
	await expect(page.locator(".commander-status")).toContainText("EVENT HORIZON");

	await stage(page, { position: 14, failedRolls: 1, currentPlayerIndex: 0 });
	await roll(page, 3, 3);
	await expectToken(page, 20);
	await expect(page.locator(".commander-status")).not.toContainText("EVENT HORIZON");
});

test("paid Black Hole escape spends fuel once and moves by the shown roll", async ({ page }) => {
	await launch(page);
	await stage(page, { position: 14, credits: 100, failedRolls: 1 });
	await roll(page, 1, 2);
	await expectToken(page, 14);
	await page.getByRole("button", { name: "BURN 50 CR", exact: true }).click();
	await expect(page.locator(".board-screen")).toHaveAttribute("data-motion", "settled");
	await expectToken(page, 17);
	await expect(page.locator(".credit-readout strong")).toHaveText("50 CR");
});

test("four fleet seats share the Earth dock without overlap", async ({ page }) => {
	await page.goto("/?e2e=1");
	await page.getByRole("button", { name: "4 PLAYERS", exact: true }).click();
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.locator('[data-space-index="0"] [data-player-id]')).toHaveCount(4);
	await expect(page.locator('[data-space-index="0"] .token-dock')).toHaveAttribute("role", "group");
});

test.describe("readable normal motion", () => {
	test.use({ reducedMotion: "no-preference" });

	test("dice and tile flight settle without a blind sleep", async ({ page }) => {
		await launch(page);
		await stage(page, { position: 26 });
		await page.evaluate(() =>
			window.__spaceMonopolyE2E?.queueDice({
				first: 1,
				second: 3,
				total: 4,
				doubles: false,
			}),
		);
		await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
		await expect(page.locator(".board-screen")).toHaveAttribute("data-motion", "dice");
		await expect(page.locator(".board-screen")).toHaveAttribute("data-motion", "settled");
		await expectToken(page, 2);
	});

	test("worst-case 12-hop warp settles within the assertion ceiling", async ({ page }) => {
		await launch(page);
		await stage(page, { position: 23 });
		await page.evaluate(() =>
			window.__spaceMonopolyE2E?.queueDice({ first: 6, second: 6, total: 12, doubles: true }),
		);
		await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
		await expect(page.locator(".board-screen")).toHaveAttribute("data-motion", "settled");
		await expectToken(page, 21);
		await expect(page.locator(".credit-readout strong")).toHaveText("1,700 CR");
	});

	test("Black Hole capture uses its staged beat before settling", async ({ page }) => {
		await launch(page);
		await stage(page, { position: 12 });
		await page.evaluate(() =>
			window.__spaceMonopolyE2E?.queueDice({ first: 1, second: 1, total: 2, doubles: true }),
		);
		await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
		await expect(page.locator(".board-screen")).toHaveAttribute("data-motion", "settled");
		await expectToken(page, 14);
	});
});
