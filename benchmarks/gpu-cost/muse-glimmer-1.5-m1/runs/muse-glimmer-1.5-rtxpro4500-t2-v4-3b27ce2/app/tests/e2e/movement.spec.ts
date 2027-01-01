import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function launch(page: Page, players = 2) {
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	if (players > 2) await page.getByRole("button", { name: `${players} Players` }).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
}

async function roll(page: Page, dice: readonly [number, number], ship = 0, position = "") {
	await page.evaluate(
		([d]) => {
			(
				window as unknown as { __xspaceQueueDice: (p: (readonly [number, number])[]) => void }
			).__xspaceQueueDice([d as readonly [number, number]]);
		},
		[dice] as const,
	);
	await page.getByTestId("roll-dice").click();
	const token = page.getByTestId(`ship-${ship}`);
	await expect(token).toHaveAttribute("data-settled", "true");
	if (position !== "") await expect(token).toHaveAttribute("data-position", position);
}

async function endTurn(page: Page) {
	await page.getByTestId("end-turn").click();
}

test("setup is the first screen and launches the board", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	page.on("console", (m) => {
		if (m.type() === "error") errors.push(m.text());
	});
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await expect(page.getByTestId("roll-dice")).toHaveCount(0);
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "0");
	await expect(page.getByTestId("ship-1")).toHaveAttribute("data-position", "0");
	expect(errors).toEqual([]);
});

test("wrap-around from 26 to 2 pays the Earth grant", async ({ page }) => {
	await launch(page);
	await roll(page, [6, 6], 0, "12");
	await endTurn(page);
	await roll(page, [1, 1], 1, "2");
	await endTurn(page);
	await roll(page, [6, 6], 0, "24");
	await endTurn(page);
	await roll(page, [1, 1], 1, "4");
	await endTurn(page);
	await roll(page, [1, 1], 0, "26");
	await endTurn(page);
	await roll(page, [1, 1], 1, "6");
	await endTurn(page);
	await roll(page, [1, 3], 0, "2");
	await expect(page.locator(".deck__standings")).toContainText("1,700 CR");
});

test("wormhole Alpha warps 7 to 21", async ({ page }) => {
	await launch(page);
	await roll(page, [3, 4], 0, "21");
});

test("wormhole Beta warps 21 to 7 and pays Earth", async ({ page }) => {
	await launch(page);
	await roll(page, [6, 6], 0, "12");
	await endTurn(page);
	await roll(page, [1, 1], 1, "2");
	await endTurn(page);
	await roll(page, [6, 3], 0, "7");
	await expect(page.locator(".deck__standings")).toContainText("1,700 CR");
});

test("black hole traps, non-doubles stays, doubles escape", async ({ page }) => {
	await launch(page);
	await roll(page, [6, 6], 0, "12");
	await endTurn(page);
	await roll(page, [1, 1], 1, "2");
	await endTurn(page);
	await roll(page, [1, 1], 0, "14");
	await expect(page.locator(".deck__standings")).toContainText("TRAPPED");
	await endTurn(page);
	await roll(page, [1, 1], 1, "4");
	await endTurn(page);
	await roll(page, [1, 2], 0, "14");
	await expect(page.locator(".deck__standings")).toContainText("TRAPPED");
	await endTurn(page);
	await roll(page, [1, 1], 1, "6");
	await endTurn(page);
	await roll(page, [2, 2], 0, "18");
	await expect(page.locator(".deck__standings")).not.toContainText("TRAPPED");
});

test("pay 50 CR escape frees without moving", async ({ page }) => {
	await launch(page);
	await roll(page, [6, 6], 0, "12");
	await endTurn(page);
	await roll(page, [1, 1], 1, "2");
	await endTurn(page);
	await roll(page, [1, 1], 0, "14");
	await page.getByTestId("pay-escape").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "14");
	await expect(page.locator(".deck__standings")).toContainText("1,450 CR");
	await expect(page.locator(".deck__standings")).not.toContainText("TRAPPED");
});

test("dice tumble runs at normal motion and settles", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await launch(page);
	await page.evaluate(() => {
		(
			window as unknown as { __xspaceQueueDice: (p: (readonly [number, number])[]) => void }
		).__xspaceQueueDice([[3, 4] as readonly [number, number]]);
	});
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-settled", "true", {
		timeout: 5_000,
	});
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21");
});
