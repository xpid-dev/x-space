import { expect, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function launch(page: import("@playwright/test").Page, dice: string) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: /LAUNCH MISSION/ })).toBeVisible();
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.getByRole("region", { name: "Space Monopoly board, 28 spaces" })).toBeVisible();
	expect(errors).toEqual([]);
	return errors;
}

async function roll(page: import("@playwright/test").Page) {
	await page.getByRole("button", { name: /roll dice|roll for doubles/i }).click();
}

async function endTurn(page: import("@playwright/test").Page) {
	await page.getByRole("button", { name: "END TURN" }).click();
}

test("setup is the first screen and launch shows the board", async ({ page }) => {
	await launch(page, "1,1");
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "0");
	await expect(page.locator('[data-space="27"]')).toContainText("The Moon");
	await expect(page.locator('[data-space="14"]')).toContainText("Black Hole");
});

test("movement: dice move the active ship", async ({ page }) => {
	await launch(page, "2,3");
	await roll(page);
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "5");
});

test("wrap-around 26 -> 2 grants the Earth payout", async ({ page }) => {
	await launch(page, "6,6;1,1;6,6;1,1;1,1;1,1;2,2");
	await roll(page); // P1 -> 12
	await endTurn(page);
	await roll(page); // P2 -> 2
	await endTurn(page);
	await roll(page); // P1 -> 24
	await endTurn(page);
	await roll(page); // P2 -> 4
	await endTurn(page);
	await roll(page); // P1 -> 26
	await endTurn(page);
	await roll(page); // P2 -> 6
	await endTurn(page);
	await roll(page); // P1 26 -> 2, +200 CR
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "2");
	await expect(page.getByLabel("Command Deck")).toContainText("1,700 CR");
});

test("wormhole Alpha warps 7 -> 21", async ({ page }) => {
	await launch(page, "3,4");
	await roll(page);
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "21");
});

test("wormhole Beta warps 21 -> 7 and grants +200 CR", async ({ page }) => {
	await launch(page, "6,6;1,1;6,3");
	await roll(page); // P1 -> 12
	await endTurn(page);
	await roll(page); // P2 -> 2
	await endTurn(page);
	await roll(page); // P1 12 -> 21, warp to 7, +200
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "7");
	await expect(page.getByLabel("Command Deck")).toContainText("1,700 CR");
});

test("black hole traps, holds on non-doubles, and doubles escape", async ({ page }) => {
	await launch(page, "6,6;1,1;1,1;1,2;3,3");
	await roll(page); // P1 -> 12
	await endTurn(page);
	await roll(page); // P2 -> 2
	await endTurn(page);
	await roll(page); // P1 -> 14, trapped
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "14");
	await expect(page.getByLabel("Command Deck")).toContainText("EVENT HORIZON");
	await roll(page); // non-doubles: stays
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "14");
	await expect(page.getByLabel("Command Deck")).toContainText("1/3 TURNS");
	await roll(page); // doubles: free and move 6 -> 20
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "20");
	await expect(page.getByLabel("Command Deck")).not.toContainText("EVENT HORIZON");
});

test("paying 50 CR escapes the black hole without moving", async ({ page }) => {
	await launch(page, "6,6;1,1;1,1");
	await roll(page);
	await endTurn(page);
	await roll(page);
	await endTurn(page);
	await roll(page); // trapped at 14
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "14");
	await page.getByRole("button", { name: /pay 50/i }).click();
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-position", "14");
	await expect(page.getByLabel("Command Deck")).toContainText("1,450 CR");
	await expect(page.getByLabel("Command Deck")).not.toContainText("EVENT HORIZON");
});
