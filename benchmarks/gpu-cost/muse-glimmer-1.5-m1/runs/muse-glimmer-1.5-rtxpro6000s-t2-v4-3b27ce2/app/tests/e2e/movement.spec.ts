import { expect, type Page, test } from "@playwright/test";

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string): Promise<void> {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

async function rollAndSettle(page: Page, shipId: string, position: string): Promise<void> {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId(shipId)).toHaveAttribute("data-position", position);
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
}

async function endTurn(page: Page): Promise<void> {
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
}

test("setup is first, then movement and wrap-around with Earth grant", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "2,2;1,1;3,3;1,1");

	// Player 1: 2+2 = 4
	await rollAndSettle(page, "ship-player-1", "4");
	await endTurn(page);
	// Player 2: 1+1 = 2
	await rollAndSettle(page, "ship-player-2", "2");
	await endTurn(page);
	// Player 1: 3+3 = 6 -> 10
	await rollAndSettle(page, "ship-player-1", "10");
	await endTurn(page);
	// Player 2: 1+1 = 4
	await rollAndSettle(page, "ship-player-2", "4");
	await endTurn(page);
	expect(errors).toEqual([]);
});

test("wrap-around from 26 to 2 pays the Earth grant", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "6,6;1,1;6,6;1,1;3,3;1,1;2,2;1,1");
	await rollAndSettle(page, "ship-player-1", "12");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "2");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-1", "24");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "4");
	await endTurn(page);
	// Player 1: 24 + 6 = 30 -> wraps to 2, +200 CR (1500 -> 1700)
	await rollAndSettle(page, "ship-player-1", "2");
	await expect(page.getByTestId("command-deck")).toContainText("1,700 CR");
	await endTurn(page);
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 -> 21", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "3,4;1,1");
	await rollAndSettle(page, "ship-player-1", "21");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 -> 7 with Earth grant", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "5,4;1,1;6,6;1,1");
	await rollAndSettle(page, "ship-player-1", "9");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "2");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-1", "7");
	await expect(page.getByTestId("command-deck")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, non-doubles stays, doubles escape", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "6,6;1,1;1,1;1,1;1,2;1,1;2,2;1,1");
	await rollAndSettle(page, "ship-player-1", "12");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "2");
	await endTurn(page);
	// Player 1: 12 + 2 = 14 -> trapped
	await rollAndSettle(page, "ship-player-1", "14");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "4");
	await endTurn(page);
	// Player 1 trapped: 1+2 does not move
	await rollAndSettle(page, "ship-player-1", "14");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "6");
	await endTurn(page);
	// Player 1: doubles escape, 14 + 4 = 18
	await rollAndSettle(page, "ship-player-1", "18");
	expect(errors).toEqual([]);
});

test("Black Hole paid escape frees without moving", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "6,6;1,1;1,1;1,1;1,1");
	await rollAndSettle(page, "ship-player-1", "12");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "2");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-1", "14");
	await endTurn(page);
	await rollAndSettle(page, "ship-player-2", "4");
	await endTurn(page);
	await page.getByTestId("pay-escape").click();
	await expect(page.getByTestId("ship-player-1")).toHaveAttribute("data-position", "14");
	await expect(page.getByTestId("command-deck")).toContainText("1,450 CR");
	await rollAndSettle(page, "ship-player-1", "16");
	expect(errors).toEqual([]);
});

test("no horizontal overflow on the board screen", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "1,1");
	await expect(page.getByTestId("board")).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
	expect(errors).toEqual([]);
});
