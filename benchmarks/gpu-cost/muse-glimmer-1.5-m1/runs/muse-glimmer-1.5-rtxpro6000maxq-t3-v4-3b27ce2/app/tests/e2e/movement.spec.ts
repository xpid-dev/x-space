import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, diceQueue: string, players = 2) {
	await page.goto(`/?diceQueue=${diceQueue}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	if (players !== 2) await page.getByTestId(`player-count-${players}`).click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

async function rollAndWait(page: Page) {
	const roll = page.getByTestId("roll-dice");
	await expect(roll).toBeEnabled();
	await roll.click();
	await expect(roll).toBeEnabled();
}

async function endTurn(page: Page) {
	const end = page.getByTestId("end-turn");
	await expect(end).toBeEnabled();
	await end.click();
}

async function shipPosition(page: Page, id: number) {
	return page.getByTestId(`ship-${id}`).getAttribute("data-position");
}

test("setup is first screen and launch builds the board", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "1,2");
	await expect(page.getByTestId("tile-0")).toBeVisible();
	await expect(page.getByTestId("tile-27")).toBeVisible();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "0");
	expect(errors).toEqual([]);
});

test("turn rotation, wrap-around and Earth grant", async ({ page }) => {
	const errors = await collectErrors(page);
	// P0: 12 -> 24, P1: 2, P0: 24+6=2 (wrap, +200)
	await launch(page, "6,6;1,1;6,6;1,1;3,3");
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("12");
	await endTurn(page);
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("24");
	await endTurn(page);
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("2");
	await expect(page.getByText("1,700 CR")).toBeVisible();
	expect(errors).toEqual([]);
});

test("wormhole Alpha warps 7 to 21", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "3,4");
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("21");
	expect(errors).toEqual([]);
});

test("wormhole Beta warps 21 to 7 with Earth grant", async ({ page }) => {
	const errors = await collectErrors(page);
	// P0: 12, P1: 2, P0: +9 -> 21 -> warp 7 (+200)
	await launch(page, "6,6;1,1;4,5");
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("7");
	await expect(page.getByText("1,700 CR")).toBeVisible();
	expect(errors).toEqual([]);
});

test("black hole traps, doubles escape and move", async ({ page }) => {
	const errors = await collectErrors(page);
	// P0: 12, P1: 2, P0: +2 -> 14 trapped, P1: 2, P0: doubles 4 -> 18
	await launch(page, "6,6;1,1;1,1;1,1;2,2");
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("14");
	await expect(page.getByText("EVENT HORIZON", { exact: true })).toBeVisible();
	await endTurn(page);
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("18");
	await expect(page.getByText("EVENT HORIZON", { exact: true })).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("trapped player pays 50 CR and escapes", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "6,6;1,1;1,1;1,2");
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 0)).toBe("14");
	await page.getByTestId("pay-escape").click();
	await expect(page.getByText("1,450 CR")).toBeVisible();
	await endTurn(page);
	await rollAndWait(page); // P1: 2 + 3 -> 5
	await expect.poll(() => shipPosition(page, 1)).toBe("5");
	expect(errors).toEqual([]);
});

test("3-player game rotates through three ships", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "1,1;1,2;1,3", 3);
	await expect(page.getByTestId("ship-2")).toBeVisible();
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await endTurn(page);
	await rollAndWait(page);
	await expect.poll(() => shipPosition(page, 2)).toBe("4");
	expect(errors).toEqual([]);
});
