import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(page: Page, playerCount: 2 | 3 | 4) {
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`player-count-${playerCount}`).click();
	await page.getByTestId("start-game").click();
	const board = page.getByTestId("board");
	await expect(board).toBeVisible();
	await expect(board).toHaveAttribute("data-player-count", String(playerCount));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function queueDice(page: Page, rolls: [number, number][]) {
	await page.evaluate((queued) => {
		window.__spaceTest?.queueDice(queued);
	}, rolls);
}

async function setPosition(page: Page, playerIndex: number, spaceIndex: number) {
	await page.evaluate(
		([player, space]) => {
			window.__spaceTest?.setPlayerPosition(player, space);
		},
		[playerIndex, spaceIndex] as const,
	);
}

async function setCredits(page: Page, playerIndex: number, credits: number) {
	await page.evaluate(
		([player, amount]) => {
			window.__spaceTest?.setPlayerCredits(player, amount);
		},
		[playerIndex, credits] as const,
	);
}

async function setHolding(
	page: Page,
	spaceIndex: number,
	ownerId: number | null,
	upgrades = 0,
	mortgaged = false,
) {
	await page.evaluate(
		([space, owner, tier, lien]) => {
			window.__spaceTest?.setHolding(space, owner, tier, lien);
		},
		[spaceIndex, ownerId, upgrades, mortgaged] as const,
	);
}

async function rollAndSettle(page: Page) {
	const board = page.getByTestId("board");
	const before = Number(await board.getAttribute("data-settled-serial"));
	await page.getByTestId("roll-button").click();
	await expect(board).toHaveAttribute("data-settled-serial", String(before + 1));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function dismissCardIfOpen(page: Page) {
	const cardDialog = page.getByTestId("card-dialog");
	if (await cardDialog.isVisible().catch(() => false)) {
		await page.getByTestId("card-continue-button").click();
		await expect(cardDialog).toHaveCount(0);
	}
}

async function passTakeoverIfOpen(page: Page) {
	const takeoverDialog = page.getByTestId("takeover-dialog");
	if (await takeoverDialog.isVisible().catch(() => false)) {
		await page.getByTestId("takeover-pass-button").click();
		await expect(takeoverDialog).toHaveCount(0);
	}
}

async function expectTokenAt(page: Page, playerIndex: number, spaceIndex: number) {
	const token = page.getByTestId(`token-p${playerIndex}`);
	await expect(token).toBeVisible();
	await expect(token).toHaveAttribute("data-space", String(spaceIndex));
}

test("buy dialog transitions, buys Mars, marks ownership, and auto-pays rent", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);

	const buyDialog = page.getByTestId("buy-dialog");
	await expect(buyDialog).toBeVisible();
	await expect(buyDialog).toContainText("Mars");
	await expect(page.getByTestId("buy-price")).toHaveText("100 CR");
	const transitionDuration = await buyDialog.evaluate(
		(node) => getComputedStyle(node).transitionDuration,
	);
	expect(transitionDuration.split(",").some((value) => Number.parseFloat(value) > 0)).toBe(true);

	await page.getByTestId("buy-button").click();
	await expect(buyDialog).toHaveCount(0);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,400");
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("owner-badge-5")).toBeVisible();
	await expect(page.getByTestId("tile-rent-5")).toContainText("10 CR");
	await expect(page.getByTestId("mission-log")).toContainText("bought Mars for 100 CR");
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();

	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");

	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 5);
	await expect(page.getByTestId("credits-p1")).toHaveText("1,490");
	await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,410");
	await expect(page.getByTestId("mission-log")).toContainText(
		"Player 2 landed on Mars, paid 10 CR to Player 1",
	);
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("upgrade prompt builds an Outpost on a planet you already own", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await page.getByTestId("buy-button").click();
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);

	// Player 2 takes a corner warp so no prompt blocks the hand-off.
	await page.getByTestId("end-turn-button").click();
	await queueDice(page, [[1, 6]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 21);
	await page.getByTestId("end-turn-button").click();

	await setPosition(page, 0, 0);
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);

	const upgradeDialog = page.getByTestId("upgrade-dialog");
	await expect(upgradeDialog).toBeVisible();
	await expect(page.getByTestId("upgrade-rent-current")).toHaveText("10 CR");
	await expect(page.getByTestId("upgrade-rent-next")).toContainText("40 CR");
	await expect(page.getByTestId("build-upgrade-button")).toContainText("50 CR");

	await page.getByTestId("build-upgrade-button").click();
	await expect(upgradeDialog).toHaveCount(0);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,350");
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-upgrades", "1");
	await expect(page.getByTestId("upgrades-5")).toBeVisible();
	await expect(page.getByTestId("upgrades-5")).toHaveAttribute("data-upgrades", "1");
	await expect(page.getByTestId("mission-log")).toContainText(
		"built Outpost 1/3 on Mars for 50 CR",
	);
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	expect(errors).toEqual([]);
});

test("System Bonus rent, liquidation via mortgages, and debt settlement", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	// Player 1 owns the Red Frontier pair; Mars has 1 Outpost. Player 2 owns Mercury + Venus.
	await setHolding(page, 5, 0, 1);
	await setHolding(page, 6, 0, 0);
	await setHolding(page, 1, 1, 0);
	await setHolding(page, 2, 1, 0);
	await setCredits(page, 1, 15);
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-pair", "true");
	await expect(page.getByTestId("tile-rent-5")).toContainText("80 CR");

	await queueDice(page, [[1, 6]]);
	await rollAndSettle(page);
	await page.getByTestId("end-turn-button").click();
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);

	const liquidation = page.getByTestId("liquidation-dialog");
	await expect(liquidation).toBeVisible();
	await expect(liquidation).toContainText("80 CR");
	await expect(page.getByTestId("debtor-credits")).toHaveText("15 CR");
	await expect(page.getByTestId("pay-debt-button")).toBeDisabled();

	await page.getByTestId("mortgage-1").click();
	await expect(page.getByTestId("debtor-credits")).toHaveText("45 CR");
	await expect(page.getByTestId("tile-1")).toHaveAttribute("data-mortgaged", "true");
	await expect(page.getByTestId("pay-debt-button")).toBeDisabled();

	await page.getByTestId("mortgage-2").click();
	await expect(page.getByTestId("debtor-credits")).toHaveText("80 CR");
	await expect(page.getByTestId("pay-debt-button")).toBeEnabled();

	await page.getByTestId("pay-debt-button").click();
	await expect(liquidation).toHaveCount(0);
	await expect(page.getByTestId("credits-p1")).toHaveText("0");
	await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,580");
	await expect(page.getByTestId("mission-log")).toContainText(
		"Player 2 owes 80 CR rent to Player 1 on Mars (System Bonus 2×)",
	);
	await expect(page.getByTestId("mission-log")).toContainText("Player 2 paid 80 CR to Player 1");
	expect(errors).toEqual([]);
});

test("3-player bankruptcy skips the eliminated pilot, releases holdings, and ends in Victory", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 3);

	await setHolding(page, 5, 0, 0);
	await setHolding(page, 1, 1, 0);
	await setCredits(page, 1, 5);
	await setCredits(page, 2, 5);

	// Player 1 takes a corner warp and hands off to Player 2.
	await queueDice(page, [[1, 6]]);
	await rollAndSettle(page);
	await dismissCardIfOpen(page);
	await passTakeoverIfOpen(page);
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");

	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	const liquidation = page.getByTestId("liquidation-dialog");
	await expect(liquidation).toBeVisible();
	await expect(page.getByTestId("liquidation-assets")).toContainText("Mercury");

	await page.getByTestId("declare-bankruptcy-button").click();
	await expect(liquidation).toHaveCount(0);
	await expect(page.getByTestId("victory-dialog")).toHaveCount(0);
	await expect(page.getByTestId("active-player")).toHaveText("Player 3");
	await expect(page.getByTestId("bankrupt-p1")).toBeVisible();
	await expect(page.getByTestId("tile-1")).not.toHaveAttribute("data-owner", "1");
	await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,505");
	await expect(page.getByTestId("mission-log")).toContainText("Player 2 declared bankruptcy");
	await expect(page.getByTestId("roll-button")).toBeEnabled();

	// Player 3 lands on the same Mars and also cannot pay.
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await page.getByTestId("declare-bankruptcy-button").click();

	const victory = page.getByTestId("victory-dialog");
	await expect(victory).toBeVisible();
	await expect(page.getByTestId("victory-winner")).toHaveText("Player 1");
	await expect(victory).toContainText("MISSION COMPLETE");
	await expect(page.getByTestId("mission-log")).toContainText("Victory! Player 1");
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("tile-1")).not.toHaveAttribute("data-owner", "1");

	await page.getByTestId("rematch-button").click();
	await expect(victory).toHaveCount(0);
	await expect(page.getByTestId("board")).toHaveAttribute("data-player-count", "3");
	await expect(page.getByTestId("active-player")).toHaveText("Player 1");
	await expect(page.getByTestId("credits-p0")).toHaveText("1,500");
	await expect(page.getByTestId("tile-5")).not.toHaveAttribute("data-owner", "0");
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("Buy/Pass dialog appears and dismisses instantly with no transition", async ({ page }) => {
		const errors = await collectErrors(page);
		await startGame(page, 2);

		await queueDice(page, [[2, 3]]);
		await rollAndSettle(page);

		const buyDialog = page.getByTestId("buy-dialog");
		await expect(buyDialog).toBeVisible();
		const transitionDuration = await buyDialog.evaluate(
			(node) => getComputedStyle(node).transitionDuration,
		);
		expect(transitionDuration.split(",").every((value) => Number.parseFloat(value) === 0)).toBe(
			true,
		);

		await page.getByTestId("pass-button").click();
		await expect(buyDialog).toHaveCount(0);
		await expect(page.getByTestId("mission-log")).toContainText("Player 1 passed on Mars");
		await expect(page.getByTestId("tile-5")).not.toHaveAttribute("data-owner", "0");
		expect(errors).toEqual([]);
	});
});
