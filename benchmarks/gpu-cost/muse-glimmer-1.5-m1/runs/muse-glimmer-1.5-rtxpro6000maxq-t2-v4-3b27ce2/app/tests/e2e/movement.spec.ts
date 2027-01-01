import { expect, type Page, test } from "@playwright/test";

test.use({
	reducedMotion: "reduce",
	// Keep each Chromium instance lean for the 256-pid container.
	launchOptions: { args: ["--disable-gpu"] },
});

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, diceQueue: string): Promise<void> {
	await page.goto(`/?dice=${diceQueue}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("board")).toBeVisible();
}

async function rollAndExpect(page: Page, playerId: number, space: number): Promise<void> {
	await page.getByTestId("roll-dice").click();
	await expect(
		page.locator(`[data-testid="ship-token"][data-player="${playerId}"]`),
	).toHaveAttribute("data-space", String(space));
}

async function endTurn(page: Page): Promise<void> {
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
}

test("setup is the first screen and launches a 3-player match", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);
	await page.getByRole("button", { name: "3 PLAYERS" }).click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("board")).toBeVisible();
	for (let id = 0; id < 3; id++) {
		await expect(page.locator(`[data-testid="ship-token"][data-player="${id}"]`)).toHaveAttribute(
			"data-space",
			"0",
		);
	}
	expect(errors).toEqual([]);
});

test("movement and wrap-around past Earth", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "1,3,1,1,6,6,2,2,3,3,1,2,2,2,1,1,1,3");
	await rollAndExpect(page, 0, 4);
	await endTurn(page);
	await rollAndExpect(page, 1, 2);
	await endTurn(page);
	await rollAndExpect(page, 0, 16);
	await endTurn(page);
	await rollAndExpect(page, 1, 6);
	await endTurn(page);
	await rollAndExpect(page, 0, 22);
	await endTurn(page);
	await rollAndExpect(page, 1, 9);
	await endTurn(page);
	await rollAndExpect(page, 0, 26);
	await endTurn(page);
	await rollAndExpect(page, 1, 11);
	await endTurn(page);
	await rollAndExpect(page, 0, 2); // 26 + 4 wraps through Earth
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 -> 21", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "1,2,1,1,1,1,1,1,1,1");
	await rollAndExpect(page, 0, 3);
	await endTurn(page);
	await rollAndExpect(page, 1, 2);
	await endTurn(page);
	await rollAndExpect(page, 0, 5);
	await endTurn(page);
	await rollAndExpect(page, 1, 4);
	await endTurn(page);
	await rollAndExpect(page, 0, 21);
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 -> 7", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6,1,1,3,2,1,1,1,1,1,1,1,1");
	await rollAndExpect(page, 0, 12);
	await endTurn(page);
	await rollAndExpect(page, 1, 2);
	await endTurn(page);
	await rollAndExpect(page, 0, 17);
	await endTurn(page);
	await rollAndExpect(page, 1, 4);
	await endTurn(page);
	await rollAndExpect(page, 0, 19);
	await endTurn(page);
	await rollAndExpect(page, 1, 6);
	await endTurn(page);
	await rollAndExpect(page, 0, 7);
	expect(errors).toEqual([]);
});

test("Black Hole traps, then doubles escape", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6,1,1,1,1,1,1,2,2");
	await rollAndExpect(page, 0, 12);
	await endTurn(page);
	await rollAndExpect(page, 1, 2);
	await endTurn(page);
	await rollAndExpect(page, 0, 14); // trapped
	await endTurn(page);
	await rollAndExpect(page, 1, 4);
	await endTurn(page);
	await rollAndExpect(page, 0, 18); // doubles escape from 14
	expect(errors).toEqual([]);
});
