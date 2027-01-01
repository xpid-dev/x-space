import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string, players = 2) {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
	if (players !== 2) await page.getByRole("button", { name: `${players} PLAYERS` }).click();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-testid="command-deck"]')).toBeVisible();
}

async function roll(page: Page, expectedDice: string) {
	await page.getByRole("button", { name: /ROLL DICE|ROLL FOR ESCAPE/i }).click();
	await expect(page.locator(".dice-tray")).toHaveAttribute("data-roll", expectedDice);
}

async function endTurn(page: Page) {
	await page.getByRole("button", { name: /END TURN/i }).click();
}

function tileToken(page: Page, playerId: number) {
	return page.locator(`.tile [data-player="${playerId}"]`);
}

async function expectPosition(page: Page, playerId: number, position: number) {
	await expect(tileToken(page, playerId)).toHaveAttribute("data-position", String(position));
}

async function credits(page: Page, playerId: number): Promise<number> {
	return Number(await page.locator(`[data-player-id="${playerId}"]`).getAttribute("data-credits"));
}

test("opens on Setup, launches 3 players, and moves with scripted dice", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "1,2", 3);
	await expect(page.locator(".tile")).toHaveCount(28);
	await roll(page, "1,2");
	await expectPosition(page, 0, 3);
	expect(errors).toEqual([]);
});

test("wraps 26 -> 2 and grants +200 CR", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "3,3,1,1,3,3,1,1,3,3,1,1,3,3,1,1,1,1,1,1,1,3,1,1");
	await roll(page, "3,3");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "3,3");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "3,3");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "3,3");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "1,1");
	await expectPosition(page, 0, 26);
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "1,3");
	await expectPosition(page, 0, 2);
	expect(await credits(page, 0)).toBe(1700);
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 -> 21 with no grant", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "2,3,1,1,1,1");
	await roll(page, "2,3");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "1,1");
	await expectPosition(page, 0, 21);
	expect(await credits(page, 0)).toBe(1500);
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 -> 7 with +200 CR", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6,1,1,3,3,1,1,1,2");
	await roll(page, "6,6");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "3,3");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "1,2");
	await expectPosition(page, 0, 7);
	expect(await credits(page, 0)).toBe(1700);
	expect(errors).toEqual([]);
});

test("Black Hole traps, non-doubles stay, doubles escape", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6,1,1,1,1,1,1,1,2,1,1,2,2");
	await roll(page, "6,6");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "1,1");
	await expectPosition(page, 0, 14);
	await expect(tileToken(page, 0)).toHaveAttribute("data-in-black-hole", "true");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "1,2");
	await expectPosition(page, 0, 14);
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "2,2");
	await expectPosition(page, 0, 18);
	await expect(tileToken(page, 0)).toHaveAttribute("data-in-black-hole", "false");
	expect(errors).toEqual([]);
});

test("Black Hole fuel payment releases the ship for 50 CR", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "6,6,1,1,1,1,1,1");
	await roll(page, "6,6");
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await roll(page, "1,1");
	await expectPosition(page, 0, 14);
	await endTurn(page);
	await roll(page, "1,1");
	await endTurn(page);
	await page.getByRole("button", { name: /PAY FUEL/i }).click();
	await expect(tileToken(page, 0)).toHaveAttribute("data-in-black-hole", "false");
	expect(await credits(page, 0)).toBe(1450);
	expect(errors).toEqual([]);
});
