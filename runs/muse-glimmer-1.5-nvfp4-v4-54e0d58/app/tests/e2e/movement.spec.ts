import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startGame(page: Page, dice: string) {
	// deck=no-shuffle keeps card draws in definition order (benign first
	// cards) so scripted positions/credits stay deterministic.
	await page.goto(`/?dice=${dice}&deck=no-shuffle`);
	await expect(page.getByTestId("start-match")).toBeVisible();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("tile-0")).toBeVisible();
	await expect(page.getByTestId("tile-27")).toBeVisible();
}

async function dismissPending(page: Page) {
	// Landings on unowned properties/galaxies (and own properties) open a
	// dialog that blocks roll/endTurn until resolved. M1 flows pass/skip.
	// Card landings open the card dialog; dismissing may chain into a
	// buy/upgrade dialog, so loop until no dialog remains.
	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			await expect
				.poll(
					async () =>
						(await page.getByTestId("pass-property").count()) +
						(await page.getByTestId("auction-drop").count()) +
						(await page.getByTestId("skip-upgrade").count()) +
						(await page.getByTestId("dismiss-card").count()) +
						(await page.getByTestId("takeover-pass").count()),
					{ timeout: 400 },
				)
				.toBe(1);
		} catch {
			break;
		}
		const pass = page.getByTestId("pass-property");
		if (
			await page
				.getByTestId("auction-drop")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("auction-drop").click();
		} else if (await pass.isVisible().catch(() => false)) await pass.click();
		else if (
			await page
				.getByTestId("skip-upgrade")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("skip-upgrade").click();
		} else if (
			await page
				.getByTestId("dismiss-card")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("dismiss-card").click();
		} else {
			await page.getByTestId("takeover-pass").click();
		}
		await page
			.locator("[data-dialog-overlay]")
			.waitFor({ state: "detached", timeout: 2_000 })
			.catch(() => {});
	}
}
async function roll(page: Page) {
	await page.getByTestId("roll-dice").click();
	await dismissPending(page);
}
const endTurn = (page: Page) => page.getByTestId("end-turn").click();
const position = (page: Page, id: number) =>
	page.getByTestId(`token-${id}`).getAttribute("data-position");

test("setup is first screen; starting shows 28 tiles with all ships at Earth", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1");
	expect(await page.locator('[data-testid^="tile-"]').count()).toBe(28);
	expect(await position(page, 0)).toBe("0");
	expect(await position(page, 1)).toBe("0");
	expect(errors).toEqual([]);
});

test("wrap-around 26 -> 2 pays the Earth grant", async ({ page }) => {
	const errors = watchErrors(page);
	// P0: 12, 24, 26, then 2+2 -> 2 (+200). P1 rolls 2 between each.
	await startGame(page, "6,6,1,1,6,6,1,1,1,1,1,1,2,2");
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
	expect(await position(page, 0)).toBe("2");
	await expect(page.getByTestId("hud-credits")).toContainText("1700");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 -> 21 with no payout", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "3,4");
	await roll(page);
	expect(await position(page, 0)).toBe("21");
	await expect(page.getByTestId("hud-credits")).toContainText("1500");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 -> 7 and pays Earth", async ({ page }) => {
	const errors = watchErrors(page);
	// P0: 12, then 6+3=9 -> 21, warps to 7 (+200). P1 rolls 2 in between.
	await startGame(page, "6,6,1,1,6,3");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	expect(await position(page, 0)).toBe("7");
	await expect(page.getByTestId("hud-credits")).toContainText("1700");
	expect(errors).toEqual([]);
});

test("Black Hole traps, non-doubles stay, doubles escape and move", async ({ page }) => {
	const errors = watchErrors(page);
	// P0: 12, then 1+1 -> 14 trapped; trapped 1+2 stays; 3+3 escapes -> 20.
	// P1 rolls 2 between each P0 turn.
	await startGame(page, "6,6,1,1,1,1,1,1,1,2,1,1,3,3");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	expect(await position(page, 0)).toBe("14");
	await expect(page.getByTestId("pay-fuel")).toBeVisible();
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	expect(await position(page, 0)).toBe("14");
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	expect(await position(page, 0)).toBe("20");
	expect(errors).toEqual([]);
});

test("Pay Fuel escapes the Black Hole without moving, then a roll moves", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "6,6,1,1,1,1,1,1,1,1");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page);
	expect(await position(page, 0)).toBe("14");
	await page.getByTestId("pay-fuel").click();
	await expect(page.getByTestId("pay-fuel")).toHaveCount(0);
	expect(await position(page, 0)).toBe("14");
	await expect(page.getByTestId("hud-credits")).toContainText("1450");
	await endTurn(page);
	await roll(page); // P1 filler
	await endTurn(page);
	await roll(page);
	expect(await position(page, 0)).toBe("16");
	expect(errors).toEqual([]);
});
