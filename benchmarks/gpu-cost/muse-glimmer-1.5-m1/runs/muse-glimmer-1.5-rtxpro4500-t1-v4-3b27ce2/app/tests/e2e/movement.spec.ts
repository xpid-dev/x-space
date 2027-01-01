import { expect, type Page, test } from "@playwright/test";

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, diceQueue: string): Promise<void> {
	await page.goto(`/?dice=${diceQueue}`);
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("command-deck")).toBeVisible();
	await expect(page.getByTestId("tile-0")).toBeVisible();
}

async function rollAndSettle(page: Page): Promise<void> {
	const roll = page.getByTestId("roll-dice");
	await roll.click();
	await expect(roll).toBeDisabled();
	// Choreography settles (≤3.2s); assert the settled state, never a blind sleep.
	await expect(roll).toBeEnabled({ timeout: 5000 });
}

async function takeTurn(page: Page): Promise<void> {
	await rollAndSettle(page);
	await page.getByTestId("end-turn").click();
}

async function expectToken(page: Page, id: number, position: number): Promise<void> {
	await expect(page.getByTestId(`ship-token-${id}`)).toHaveAttribute(
		"data-position",
		String(position),
	);
}

test("setup is the first screen and launches a 2-player board", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await expect(page.getByTestId("command-deck")).toHaveCount(0);
	await page.getByTestId("player-count-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("command-deck")).toBeVisible();
	await expect(page.locator("[data-testid^='tile-']")).toHaveCount(28);
	await expectToken(page, 0, 0);
	await expectToken(page, 1, 0);
	expect(errors).toEqual([]);
});

test("normal move and end-turn rotation", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "2,3;1,1");
	await rollAndSettle(page);
	await expectToken(page, 0, 5);
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("active-player")).toContainText("Cassini-2");
	await rollAndSettle(page);
	await expectToken(page, 1, 2);
	expect(errors).toEqual([]);
});

test("wrap-around past Earth grants +200 CR", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "6,6;1,1;6,6;1,1;6,6");
	await takeTurn(page); // P1 → 12
	await takeTurn(page); // P2 → 2
	await takeTurn(page); // P1 → 24
	await takeTurn(page); // P2 → 4
	await rollAndSettle(page); // P1: 24 + 12 → 8
	// 24 + 12 = 36 → 8, crossing Earth exactly once.
	await expectToken(page, 0, 8);
	await expect(page.getByTestId("active-player")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("wormhole Alpha warps 7 → 21 and Beta warps 21 → 7 with +200 CR", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "3,4;1,1;6,6;1,1;6,6;1,1;2,2");
	await rollAndSettle(page);
	await expectToken(page, 0, 21);
	await expect(page.getByTestId("command-deck")).toContainText("Wormhole Alpha");
	await page.getByTestId("end-turn").click();
	await takeTurn(page); // P2 → 2
	await takeTurn(page); // P1: 21 + 12 → 5 (Earth grant)
	await takeTurn(page); // P2 → 4
	await takeTurn(page); // P1: 5 + 12 → 17
	await takeTurn(page); // P2 → 6
	await rollAndSettle(page); // P1: 17 + 4 → 21, warps to 7
	await expectToken(page, 0, 7);
	await expect(page.getByTestId("command-deck")).toContainText("Wormhole Beta");
	await expect(page.getByTestId("active-player")).toContainText("1,900 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, non-doubles stay, doubles escape", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "1,1;1,1;6,6;1,1;1,2;1,1;2,2");
	await takeTurn(page); // P1 → 2
	await takeTurn(page); // P2 → 2
	await rollAndSettle(page); // P1: 2 + 12 → 14 trapped
	await expectToken(page, 0, 14);
	await expect(page.getByTestId("pay-escape")).toBeVisible();
	await page.getByTestId("end-turn").click();
	await takeTurn(page); // P2 → 4
	await rollAndSettle(page); // P1: non-doubles, stays trapped
	await expectToken(page, 0, 14);
	await page.getByTestId("end-turn").click();
	await takeTurn(page); // P2 → 6
	await rollAndSettle(page); // P1: doubles 2+2 → 18
	await expectToken(page, 0, 18);
	await expect(page.getByTestId("pay-escape")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Pay 50 CR escape frees a trapped ship and moves it", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, "1,1;1,1;6,6;1,1;1,2");
	await takeTurn(page); // P1 → 2
	await takeTurn(page); // P2 → 2
	await rollAndSettle(page); // P1: 2 + 12 → 14 trapped
	await page.getByTestId("end-turn").click();
	await takeTurn(page); // P2 → 4
	const pay = page.getByTestId("pay-escape");
	await expect(pay).toBeEnabled();
	await pay.click();
	await expect(pay).toHaveAttribute("aria-pressed", "true");
	await rollAndSettle(page); // P1 pays 50, moves 1+2 → 17
	await expectToken(page, 0, 17);
	await expect(page.getByTestId("active-player")).toContainText("1,450 CR");
	expect(errors).toEqual([]);
});
