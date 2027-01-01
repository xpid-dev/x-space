import { expect, type Page, test } from "@playwright/test";

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string): Promise<string[]> {
	const errors = collectErrors(page);
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator('.tile[data-index="0"]')).toBeVisible();
	return errors;
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: /ROLL DICE|ROLL TO ESCAPE/ }).click();
}

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
}

async function expectPosition(page: Page, player: number, position: number): Promise<void> {
	await expect(page.locator(`.tile .ship-token[data-player="${player}"]`)).toHaveAttribute(
		"data-position",
		String(position),
	);
}

test.describe("movement (reduced motion, deterministic dice)", () => {
	test.use({ reducedMotion: "reduce" });

	test("plain move advances by the dice total", async ({ page }) => {
		const errors = await launch(page, "2,3,1,2");
		await roll(page);
		await expectPosition(page, 0, 5);
		await endTurn(page);
		await roll(page);
		await expectPosition(page, 1, 3);
		expect(errors).toEqual([]);
	});

	test("wrap-around 26 -> 2 pays the Earth grant", async ({ page }) => {
		const errors = await launch(page, "6,6,1,2,6,6,1,2,1,1,1,2,2,2");
		await roll(page); // P1 -> 12
		await endTurn(page);
		await roll(page); // P2 -> 3
		await endTurn(page);
		await roll(page); // P1 -> 24
		await endTurn(page);
		await roll(page); // P2 -> 6
		await endTurn(page);
		await roll(page); // P1 -> 26
		await endTurn(page);
		await roll(page); // P2 -> 9
		await endTurn(page);
		await roll(page); // P1 wraps 26 + 4 -> 2
		await expectPosition(page, 0, 2);
		await expect(page.getByText("Earth Flyby: +200 CR Mission Grant credited")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("wormhole Alpha warps 7 -> 21", async ({ page }) => {
		const errors = await launch(page, "3,4");
		await roll(page);
		await expectPosition(page, 0, 21);
		expect(errors).toEqual([]);
	});

	test("wormhole Beta warps 21 -> 7", async ({ page }) => {
		const errors = await launch(page, "6,6,1,2,6,3");
		await roll(page); // P1 -> 12
		await endTurn(page);
		await roll(page); // P2 -> 3
		await endTurn(page);
		await roll(page); // P1 -> 21, warps to 7
		await expectPosition(page, 0, 7);
		expect(errors).toEqual([]);
	});

	test("black hole traps, then doubles escape", async ({ page }) => {
		const errors = await launch(page, "6,6,1,2,1,1,1,2,2,2");
		await roll(page); // P1 -> 12
		await endTurn(page);
		await roll(page); // P2 -> 3
		await endTurn(page);
		await roll(page); // P1 -> 14, trapped
		await expectPosition(page, 0, 14);
		await expect(page.getByText("BLACK HOLE", { exact: true })).toBeVisible();
		await endTurn(page);
		await roll(page); // P2 -> 6
		await endTurn(page);
		await roll(page); // P1 doubles -> 18
		await expectPosition(page, 0, 18);
		expect(errors).toEqual([]);
	});

	test("voluntary 50 CR escape frees a trapped ship in place", async ({ page }) => {
		const errors = await launch(page, "6,6,1,2,1,1");
		await roll(page);
		await endTurn(page);
		await roll(page);
		await endTurn(page);
		await roll(page); // P1 trapped at 14
		await expectPosition(page, 0, 14);
		await page.getByRole("button", { name: /BURN 50 CR/ }).click();
		await expectPosition(page, 0, 14);
		await expect(page.getByText("BLACK HOLE", { exact: true })).toHaveCount(0);
		expect(errors).toEqual([]);
	});
});

test("normal motion tumbles dice then flies tile-by-tile to the settled position", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.goto("/?dice=2,3");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator('.tile[data-index="0"]')).toBeVisible();
	await roll(page);
	await page.waitForSelector(".die-cube--rolling", { timeout: 2_000 });
	await expectPosition(page, 0, 5);
	expect(errors).toEqual([]);
});
