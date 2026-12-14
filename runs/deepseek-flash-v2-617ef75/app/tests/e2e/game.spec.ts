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
	await expect(page.getByTestId("board")).toHaveCount(0);
	await page.getByTestId(`player-count-${playerCount}`).click();
	await expect(page.getByTestId(`player-count-${playerCount}`)).toHaveAttribute(
		"aria-pressed",
		"true",
	);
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

async function rollAndSettle(page: Page) {
	const board = page.getByTestId("board");
	const before = Number(await board.getAttribute("data-settled-serial"));
	await page.getByTestId("roll-button").click();
	await expect(board).toHaveAttribute("data-settled-serial", String(before + 1));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function endTurn(page: Page) {
	const cardDialog = page.getByTestId("card-dialog");
	if (await cardDialog.isVisible().catch(() => false)) {
		await page.getByTestId("card-continue-button").click();
		await expect(cardDialog).toHaveCount(0);
	}
	const takeoverDialog = page.getByTestId("takeover-dialog");
	if (await takeoverDialog.isVisible().catch(() => false)) {
		await page.getByTestId("takeover-pass-button").click();
		await expect(takeoverDialog).toHaveCount(0);
	}
	const buyDialog = page.getByTestId("buy-dialog");
	if (await buyDialog.isVisible().catch(() => false)) {
		await page.getByTestId("pass-button").click();
		await expect(buyDialog).toHaveCount(0);
	}
	const upgradeDialog = page.getByTestId("upgrade-dialog");
	if (await upgradeDialog.isVisible().catch(() => false)) {
		await page.getByTestId("skip-upgrade-button").click();
		await expect(upgradeDialog).toHaveCount(0);
	}
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("end-turn-button")).toBeDisabled();
}

async function expectTokenAt(page: Page, playerIndex: number, spaceIndex: number) {
	const token = page.getByTestId(`token-p${playerIndex}`);
	await expect(token).toBeVisible();
	await expect(token).toHaveAttribute("data-space", String(spaceIndex));
	await expect(
		page.locator(`[data-testid="tile-${spaceIndex}"] [data-testid="token-p${playerIndex}"]`),
	).toBeVisible();
}

test("setup is the first screen and 3-player tokens occupy distinct 2x2 grid slots", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 3);

	await expect(page.getByTestId("active-player")).toHaveText("Player 1");
	await expect(page.getByTestId("token-grid-0")).toBeVisible();

	const boxes = await Promise.all(
		[0, 1, 2].map(async (id) => {
			const token = page.getByTestId(`token-p${id}`);
			await expect(token).toBeVisible();
			await expect(token).toHaveAttribute("data-space", "0");
			const box = await token.boundingBox();
			expect(box).not.toBeNull();
			return box as { x: number; y: number; width: number; height: number };
		}),
	);

	// Sharing Earth must not overlap: each token occupies its own 2x2 sub-grid cell.
	for (let i = 0; i < boxes.length; i++) {
		for (let j = i + 1; j < boxes.length; j++) {
			const a = boxes[i];
			const b = boxes[j];
			if (!a || !b) continue;
			const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
			const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
			expect(overlapX <= 1 || overlapY <= 1).toBe(true);
		}
	}

	await expect(page.getByTestId("roll-button")).toBeEnabled();
	await expect(page.getByTestId("end-turn-button")).toBeDisabled();
	expect(errors).toEqual([]);
});

test("wrap-around from 26 to 2 pays the Earth grant and animates movement", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await setPosition(page, 0, 26);
	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);

	await expectTokenAt(page, 0, 2);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,700");
	await expect(page.getByTestId("board")).toHaveAttribute("data-last-motion", "animated");
	await expect(page.getByTestId("event-banner")).toContainText("Earth");
	await expect(page.getByTestId("mission-log")).toContainText("passed Earth");

	await endTurn(page);
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");
	await queueDice(page, [[1, 6]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 21);
	expect(errors).toEqual([]);
});

test("Wormhole Alpha (7 -> 21) and Wormhole Beta (21 -> 7 + Earth grant) warp in the browser", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	// From Earth [3,4] = 7 -> Wormhole Alpha warps to 21.
	await queueDice(page, [[3, 4]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 21);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,500");
	await expect(page.getByTestId("headline")).toContainText("Wormhole Alpha");
	await expect(page.getByTestId("board")).toHaveAttribute("data-last-motion", "animated");

	// Position at 17, then [1,3] = 21 -> Wormhole Beta warps to 7 and grants +200.
	await endTurn(page);
	await queueDice(page, [[1, 1]]);
	await rollAndSettle(page);
	await endTurn(page);
	await setPosition(page, 0, 17);
	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 7);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,700");
	await expect(page.getByTestId("headline")).toContainText("Wormhole Beta");
	await expect(page.getByTestId("mission-log")).toContainText("+200 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, holds on failed rolls, and releases on doubles", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await setPosition(page, 0, 10);
	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);

	await expectTokenAt(page, 0, 14);
	await expect(page.getByTestId("trap-alert")).toBeVisible();
	await expect(page.getByTestId("trapped-p0")).toBeVisible();
	await expect(page.getByTestId("headline")).toContainText("Black Hole");

	// Hand off to Player 2 and back, then fail a trapped roll.
	await endTurn(page);
	await queueDice(page, [[1, 2]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 3);
	await endTurn(page);

	await queueDice(page, [[1, 2]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 14);
	await expect(page.getByTestId("trap-alert")).toBeVisible();
	await expect(page.getByTestId("mission-log")).toContainText("remained trapped");

	// Return for another trapped turn and roll doubles [3,3] -> move 14 -> 20.
	await endTurn(page);
	await queueDice(page, [[1, 1]]);
	await rollAndSettle(page);
	await endTurn(page);
	await queueDice(page, [[3, 3]]);
	await rollAndSettle(page);

	await expectTokenAt(page, 0, 20);
	await expect(page.getByTestId("trap-alert")).toHaveCount(0);
	await expect(page.getByTestId("trapped-p0")).toHaveCount(0);
	await expect(page.getByTestId("headline")).toContainText("Doubles");
	expect(errors).toEqual([]);
});

test("Black Hole paid escape burns 50 CR fuel and frees the ship", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await setPosition(page, 0, 12);
	await queueDice(page, [[1, 1]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 14);
	await expect(page.getByTestId("trap-alert")).toBeVisible();

	await endTurn(page);
	await queueDice(page, [[1, 1]]);
	await rollAndSettle(page);
	await endTurn(page);

	await page.getByTestId("pay-fuel-button").click();
	await expect(page.getByTestId("credits-p0")).toHaveText("1,450");
	await expect(page.getByTestId("trap-alert")).toHaveCount(0);
	await expect(page.getByTestId("roll-button")).toBeEnabled();

	await queueDice(page, [[1, 2]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 17);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,450");
	expect(errors).toEqual([]);
});

test("4-player match: all four ships roll and rotate turns", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 4);

	await expect(page.getByTestId("token-grid-0")).toBeVisible();
	for (let id = 0; id < 4; id++) {
		await expectTokenAt(page, id, 0);
	}

	// Avoid card sectors (4/11/18/25) so random movement cards can never change the
	// asserted destination while still exercising four distinct rolls and dialogs.
	const rolls: { dice: [number, number]; destination: number }[] = [
		{ dice: [1, 1], destination: 2 },
		{ dice: [1, 2], destination: 3 },
		{ dice: [2, 3], destination: 5 },
		{ dice: [1, 5], destination: 6 },
	];

	for (const [index, step] of rolls.entries()) {
		await expect(page.getByTestId("active-player")).toHaveText(`Player ${index + 1}`);
		await queueDice(page, [step.dice]);
		await rollAndSettle(page);
		await expectTokenAt(page, index, step.destination);
		if (index < rolls.length - 1) {
			await endTurn(page);
		}
	}
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("renders movement instantly without a travelling token", async ({ page }) => {
		const errors = await collectErrors(page);
		await startGame(page, 2);

		await setPosition(page, 0, 26);
		await queueDice(page, [[1, 3]]);
		await rollAndSettle(page);

		await expectTokenAt(page, 0, 2);
		await expect(page.getByTestId("credits-p0")).toHaveText("1,700");
		await expect(page.getByTestId("board")).toHaveAttribute("data-last-motion", "instant");
		await expect(page.getByTestId("moving-token")).toHaveCount(0);
		expect(errors).toEqual([]);
	});
});
