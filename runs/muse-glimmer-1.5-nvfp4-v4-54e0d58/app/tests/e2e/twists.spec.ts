import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startCustom(page: Page, dice: string, deck = "no-shuffle") {
	await page.goto(`/?dice=${dice}&deck=${deck}`);
	await expect(page.getByTestId("start-match")).toBeVisible();
	await page.getByTestId("player-name-0").fill("Ada");
	await page.getByTestId("player-name-1").fill("Bo");
	await page.getByTestId("color-0-5").click(); // orange
	await page.getByTestId("icon-0-compass").click();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("setup customizes names, colors, icons, and modifiers", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=1,1");
	await page.getByTestId("player-name-0").fill("Ada");
	await page.getByTestId("player-name-1").fill("Bo");
	await page.getByTestId("color-0-5").click();
	await page.getByTestId("icon-0-compass").click();
	await page.getByTestId("modifier-quick-start").click();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("hud-credits")).toContainText("1500"); // Quick Start is free
	await expect(page.locator('[data-testid^="tile-"][data-owner]')).toHaveCount(4); // 2 per player
	expect(errors).toEqual([]);
});

test("help opens from setup and from the HUD without disrupting the turn", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/");
	await page.getByTestId("help-from-setup").click();
	await expect(page.getByTestId("help-screen")).toContainText("Objective");
	await expect(page.getByTestId("help-screen")).toContainText("Hostile Takeover");
	await page.getByTestId("help-close").click();
	await expect(page.getByTestId("help-screen")).toHaveCount(0);

	await startCustom(page, "1,1");
	await page.getByTestId("help-from-board").click();
	await expect(page.getByTestId("help-screen")).toContainText("Cosmic Anomaly");
	await page.getByTestId("help-done").click();
	await expect(page.getByTestId("help-screen")).toHaveCount(0);
	// Turn untouched: still Ada's, still able to roll.
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	expect(errors).toEqual([]);
});

test("turn banner names the new captain after End Turn", async ({ page }) => {
	const errors = watchErrors(page);
	await startCustom(page, "1,1");
	await expect(page.getByTestId("turn-banner")).toContainText("Ada");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("turn-banner")).toContainText("Bo");
	expect(errors).toEqual([]);
});

test("landing on a card opens the card dialog and dismissing unblocks End Turn", async ({
	page,
}) => {
	const errors = watchErrors(page);
	// 2+2 from Earth -> Cosmic Anomaly (space 4). no-shuffle: first card collects 25.
	await startCustom(page, "2,2");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("card-dialog")).toContainText("Lucky Meteor Shower");
	await page.getByTestId("dismiss-card").click();
	await expect(page.getByTestId("hud-credits")).toContainText("1525");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("turn-banner")).toContainText("Bo");
	expect(errors).toEqual([]);
});

test("hostile takeover offers a 2x buyout on an un-upgraded property", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?dice=1,1,1,1&deck=no-shuffle");
	await page.getByTestId("modifier-hostile-takeover").click();
	await page.getByTestId("start-match").click();
	await page.getByTestId("roll-dice").click(); // Player 1 -> Venus
	await page.getByTestId("buy-property").click();
	await page.getByTestId("end-turn").click();
	await page.getByTestId("roll-dice").click(); // Player 2 -> Venus
	await expect(page.getByTestId("takeover-dialog")).toContainText("120 CR");
	await page.getByTestId("takeover-buy").click();
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "1");
	expect(errors).toEqual([]);
});
