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

async function launch(page: Page, dice: string) {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator(".board")).toBeVisible();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
	await expect(page.locator("[data-space-index]")).toHaveCount(28);
}

async function roll(page: Page) {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
}

async function endTurn(page: Page) {
	await page.getByRole("button", { name: "END TURN" }).click();
}

async function expectTokenAt(page: Page, playerIndex: number, position: string) {
	await expect(page.locator(`.tile [data-player-index="${playerIndex}"]`)).toHaveAttribute(
		"data-position",
		position,
	);
}

test("setup is the entry screen and launching opens the board", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "1,1");
	await expectTokenAt(page, 0, "0");
	await expectTokenAt(page, 1, "0");
	expect(errors).toEqual([]);
});

test("plain roll moves the token the rolled distance", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "2,1");
	await roll(page);
	await expectTokenAt(page, 0, "3");
	expect(errors).toEqual([]);
});

test("roll wraps from 26 to 2 and pays the Earth grant", async ({ page }) => {
	const errors = watchErrors(page);
	// P0: 12 -> 24 -> 26 -> wrap to 2; P1 fills with 1,1 between turns.
	await launch(page, "6,6;1,1;6,6;1,1;1,1;1,1;2,2");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expectTokenAt(page, 0, "2");
	await expect(page.locator(".standings li").first()).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 -> 21 without payout", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page, "3,4");
	await roll(page);
	await expectTokenAt(page, 0, "21");
	await expect(page.locator(".standings li").first()).toContainText("1,500 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 -> 7 with payout", async ({ page }) => {
	const errors = watchErrors(page);
	// P0: 3,4 -> warp Alpha to 21; then 6,6 -> 5; then 4,4 -> 13... use a
	// cleaner path: P0 reaches 19 (6,6 + 3,4), then 1,1 lands 21 -> warp 7.
	await launch(page, "6,6;1,1;3,4;1,1;1,1");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expectTokenAt(page, 0, "19");
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expectTokenAt(page, 0, "7");
	await expect(page.locator(".standings li").first()).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, failed roll stays, doubles escape", async ({ page }) => {
	const errors = watchErrors(page);
	// P0: 12 -> 14 (trap) -> failed 1,2 -> doubles 2,2 escape to 18.
	await launch(page, "6,6;1,1;1,1;1,1;1,2;1,1;2,2");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expectTokenAt(page, 0, "14");
	await expect(page.getByText("BLACK HOLE").first()).toBeVisible();
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expectTokenAt(page, 0, "14");
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expectTokenAt(page, 0, "18");
	expect(errors).toEqual([]);
});

test("paying 50 CR frees a trapped ship without moving", async ({ page }) => {
	const errors = watchErrors(page);
	// P0 traps on 14; after P1's turn, P0 pays before rolling, then rolls 1,2 -> 17.
	await launch(page, "6,6;1,1;1,1;1,1;1,2");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	await expectTokenAt(page, 0, "14");
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await page.getByRole("button", { name: "PAY 50 CR ESCAPE" }).click();
	await expect(page.locator(".standings li").first()).toContainText("1,450 CR");
	await roll(page);
	await expectTokenAt(page, 0, "17");
	expect(errors).toEqual([]);
});

test("normal-motion roll settles via the staged flight", async ({ browser }) => {
	const context = await browser.newContext({
		viewport: { width: 1440, height: 900 },
		reducedMotion: "no-preference",
	});
	const page = await context.newPage();
	const errors = watchErrors(page);
	await launch(page, "2,1");
	// Rolling disables the CTA while the dice tumble and flight play out.
	// The moving token carries the 3D-hop treatment (`.flying`) during flight.
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator('.tile [data-player-index="0"].flying')).toBeVisible();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
	await expectTokenAt(page, 0, "3");
	expect(errors).toEqual([]);
	await context.close();
});
