import { expect, type Page, test } from "@playwright/test";

async function launch(page: Page, dice: string) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await expect(page.getByTestId("board")).toBeHidden();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

async function reducedLaunch(page: Page, dice: string) {
	await page.emulateMedia({ reducedMotion: "reduce" });
	return launch(page, dice);
}

async function expectSpace(page: Page, player: number, space: number) {
	await expect(page.locator(`[data-testid="ship-token"][data-player="${player}"]`)).toHaveAttribute(
		"data-space",
		String(space),
	);
}

async function roll(page: Page) {
	await page.getByTestId("roll-dice").click();
	await expect(page.locator('[data-choreography="idle"]')).toBeVisible();
}

async function endTurn(page: Page) {
	await page.getByTestId("end-turn").click();
}

test("setup is first; basic movement and turn rotation", async ({ page }) => {
	const errors = await reducedLaunch(page, "2,3,1,1");
	await expectSpace(page, 0, 0);
	await roll(page);
	await expectSpace(page, 0, 5);
	await endTurn(page);
	await roll(page);
	await expectSpace(page, 1, 2);
	expect(errors).toEqual([]);
});

test("wrap-around 26 → 2 grants the Earth payout", async ({ page }) => {
	const errors = await reducedLaunch(page, "6,6,1,1,6,6,1,2,1,1,1,2,2,2");
	await roll(page); // P0 → 12
	await endTurn(page);
	await roll(page); // P1 → 2
	await endTurn(page);
	await roll(page); // P0 → 24
	await endTurn(page);
	await roll(page); // P1 → 5
	await endTurn(page);
	await roll(page); // P0 → 26
	await endTurn(page);
	await roll(page); // P1 → 8
	await endTurn(page);
	await roll(page); // P0 → wraps to 2
	await expectSpace(page, 0, 2);
	await expect(page.getByTestId("command-deck")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("wormhole Alpha warps 7 → 21", async ({ page }) => {
	const errors = await reducedLaunch(page, "3,4");
	await roll(page);
	await expectSpace(page, 0, 21);
	expect(errors).toEqual([]);
});

test("wormhole Beta warps 21 → 7", async ({ page }) => {
	const errors = await reducedLaunch(page, "6,6,1,1,3,4,1,1,1,1");
	await roll(page); // P0 → 12
	await endTurn(page);
	await roll(page); // P1 → 2
	await endTurn(page);
	await roll(page); // P0 → 19
	await endTurn(page);
	await roll(page); // P1 → 4
	await endTurn(page);
	await roll(page); // P0 → 21, warp → 7
	await expectSpace(page, 0, 7);
	expect(errors).toEqual([]);
});

test("Black Hole traps, non-doubles stay, doubles escape and move", async ({ page }) => {
	const errors = await reducedLaunch(page, "6,6,1,1,1,1,1,1,1,2,1,1,3,3");
	await roll(page); // P0 → 12
	await endTurn(page);
	await roll(page); // P1 → 2
	await endTurn(page);
	await roll(page); // P0 → 14 trapped
	await expectSpace(page, 0, 14);
	await expect(page.getByTestId("command-deck")).toContainText("BLACK HOLE");
	await endTurn(page);
	await roll(page); // P1 → 4
	await endTurn(page);
	await roll(page); // P0 non-doubles: stays
	await expectSpace(page, 0, 14);
	await endTurn(page);
	await roll(page); // P1 → 6
	await endTurn(page);
	await roll(page); // P0 doubles: escapes → 20
	await expectSpace(page, 0, 20);
	expect(errors).toEqual([]);
});

test("paid escape frees the ship for 50 CR without moving", async ({ page }) => {
	const errors = await reducedLaunch(page, "6,6,1,1,1,1,1,1,2,3");
	await roll(page); // P0 → 12
	await endTurn(page);
	await roll(page); // P1 → 2
	await endTurn(page);
	await roll(page); // P0 → 14 trapped
	await endTurn(page);
	await roll(page); // P1 → 4
	await endTurn(page);
	const pay = page.getByTestId("pay-escape");
	await expect(pay).toBeEnabled();
	await pay.click();
	await expectSpace(page, 0, 14);
	await expect(page.getByTestId("command-deck")).toContainText("1,450 CR");
	await expect(pay).toBeDisabled();
	await roll(page); // P0 → 19
	await expectSpace(page, 0, 19);
	expect(errors).toEqual([]);
});

test("normal motion choreography settles to the engine position", async ({ page }) => {
	const errors = await launch(page, "2,3");
	await roll(page);
	await expectSpace(page, 0, 5);
	expect(errors).toEqual([]);
});

test("repeated identical Earth Flyby log entries do not crash the dispatch log", async ({
	page,
}) => {
	const errors = await reducedLaunch(page, "6,6,1,1,6,6,1,1,1,1,1,1,1,2,1,1,1,1,6,6,1,1,6,6");
	for (let i = 0; i < 12; i++) {
		await roll(page);
		await endTurn(page);
	}
	// Players 0 and 1 each wrap past Earth; the identical log strings must not
	// trip Svelte's keyed-each duplicate check.
	const grants = page
		.getByTestId("command-deck")
		.locator(".log__entry", { hasText: "Earth Flyby" });
	await expect(grants).toHaveCount(2);
	await expect(page.getByTestId("board")).toBeVisible();
	expect(errors).toEqual([]);
});

async function expectTilesFit(page: Page) {
	const clipped = await page.evaluate(
		() =>
			[...document.querySelectorAll<HTMLElement>('[data-testid="tile"]')].filter(
				(el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
			).length,
	);
	expect(clipped).toBe(0);
	for (const space of [7, 21]) {
		await expect(
			page.locator(`[data-testid="tile"][data-space="${space}"] .tile__readout`),
		).toHaveText("WARP +14");
	}
	await expect(page.locator('[data-testid="tile"][data-space="0"] .tile__readout')).toHaveText(
		"+200 CR",
	);
}

test("tiles fit their cells and readouts are unclipped at tablet size", async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	const errors = await reducedLaunch(page, "1,2");
	await expectTilesFit(page);
	expect(errors).toEqual([]);
});

test("tiles fit their cells and readouts are unclipped at mobile size", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	const errors = await reducedLaunch(page, "1,2");
	await expectTilesFit(page);
	expect(errors).toEqual([]);
});

test("board fills viewport with no horizontal overflow", async ({ page }) => {
	await reducedLaunch(page, "1,2");
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(2);
	await expect(page.locator('[data-testid="tile"]')).toHaveCount(28);
});
