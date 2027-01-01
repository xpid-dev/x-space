import { expect, type Page, test } from "@playwright/test";

async function expectNoErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchTwoPlayers(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-index='0']")).toBeVisible();
	await expect(page.locator(".board-grid")).toBeVisible();
}

/** Queue one dice pair, roll, and assert the settled display position. */
async function rollAndExpect(
	page: Page,
	dice: [number, number],
	playerLabel: string,
	expectedPosition: number,
): Promise<void> {
	await page.evaluate((pair) => {
		const w = window as unknown as { __xspaceTestDice?: number[][] };
		if (w.__xspaceTestDice === undefined) w.__xspaceTestDice = [];
		w.__xspaceTestDice.push(pair);
	}, dice);
	await page.getByRole("button", { name: /ROLL DICE|ROLL TO ESCAPE/ }).click();
	await expect(page.locator(`[data-player='${playerLabel}']`)).toHaveAttribute(
		"data-position",
		String(expectedPosition),
		{ timeout: 5000 },
	);
	await expect(page.locator(`[data-player='${playerLabel}']`)).toHaveAttribute(
		"data-settled-position",
		String(expectedPosition),
	);
}

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
}

test("wrap-around, both wormholes and Black Hole trap / doubles escape", async ({ page }) => {
	const errors = await expectNoErrors(page);
	await launchTwoPlayers(page);

	// P1: 0 + 7 -> Wormhole Alpha warps to 21.
	await rollAndExpect(page, [3, 4], "P1", 21);
	await endTurn(page);
	// P2: 0 + 2 -> 2.
	await rollAndExpect(page, [1, 1], "P2", 2);
	await endTurn(page);
	// P1: 21 + 6 -> 27.
	await rollAndExpect(page, [3, 3], "P1", 27);
	await endTurn(page);
	// P2: 2 + 11 -> 13.
	await rollAndExpect(page, [6, 5], "P2", 13);
	await endTurn(page);
	// P1: 27 + 3 wraps to 2 with the Earth grant.
	await rollAndExpect(page, [1, 2], "P1", 2);
	await expect(page.locator(".standing").first()).toContainText("1,700 CR");
	await endTurn(page);
	// P2: 13 + 3 -> 16.
	await rollAndExpect(page, [1, 2], "P2", 16);
	await endTurn(page);
	// P1: 2 + 9 -> 11.
	await rollAndExpect(page, [4, 5], "P1", 11);
	await endTurn(page);
	// P2: 16 + 5 -> Wormhole Beta (21) warps to 7 with the Earth grant.
	await rollAndExpect(page, [2, 3], "P2", 7);
	await endTurn(page);
	// P1: 11 + 4 -> 15.
	await rollAndExpect(page, [2, 2], "P1", 15);
	await endTurn(page);
	// P2: 7 + 7 -> Black Hole (14), trapped.
	await rollAndExpect(page, [3, 4], "P2", 14);
	await expect(page.locator(".command-deck")).toContainText("BLACK HOLE");
	await endTurn(page);
	// P1: 15 + 3 -> 18.
	await rollAndExpect(page, [1, 2], "P1", 18);
	await endTurn(page);
	// P2 trapped: non-doubles stays at 14.
	await rollAndExpect(page, [1, 2], "P2", 14);
	await endTurn(page);
	// P1: 18 + 2 -> 20.
	await rollAndExpect(page, [1, 1], "P1", 20);
	await endTurn(page);
	// P2 trapped: doubles escape, 14 + 6 -> 20.
	await rollAndExpect(page, [3, 3], "P2", 20);
	await expect(page.locator(".command-deck")).not.toContainText("BLACK HOLE");

	expect(errors).toEqual([]);
});

test("paid fuel escape frees a trapped ship and costs 50 CR", async ({ page }) => {
	const errors = await expectNoErrors(page);
	await launchTwoPlayers(page);

	await rollAndExpect(page, [1, 2], "P1", 3);
	await endTurn(page);
	await rollAndExpect(page, [4, 4], "P2", 8);
	await endTurn(page);
	await rollAndExpect(page, [1, 1], "P1", 5);
	await endTurn(page);
	// P2: 8 + 6 -> Black Hole (14).
	await rollAndExpect(page, [3, 3], "P2", 14);
	await endTurn(page);
	await rollAndExpect(page, [1, 2], "P1", 8);
	await endTurn(page);

	await page.evaluate(() => {
		const w = window as unknown as { __xspaceTestDice?: number[][] };
		if (w.__xspaceTestDice === undefined) w.__xspaceTestDice = [];
		w.__xspaceTestDice.push([1, 2]);
	});
	await page.getByRole("button", { name: "PAY 50 CR & ROLL" }).click();
	await expect(page.locator("[data-player='P2']")).toHaveAttribute("data-position", "17");
	await expect(page.locator(".command-deck")).toContainText("1,450 CR");
	expect(errors).toEqual([]);
});

test("all 28 tiles render with a 2x2 dock and no horizontal overflow", async ({ page }) => {
	await launchTwoPlayers(page);
	await expect(page.locator("[data-index]")).toHaveCount(28);
	await expect(page.locator("[data-player]")).toHaveCount(2);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth + 2,
	);
	expect(overflow).toBe(false);
});

test("New Game returns to the Setup screen", async ({ page }) => {
	await launchTwoPlayers(page);
	await page.getByRole("button", { name: "NEW GAME" }).click();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
});
