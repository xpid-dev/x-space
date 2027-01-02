import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test("custom name and modifier toggle launch a configured mission", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/?dice=1,2");
	await expect(page.getByTestId("player-name-0")).toBeVisible();
	await page.getByTestId("player-name-0").fill("KIRA-9");
	await page.getByTestId("modifier-quick-start").click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	await expect(
		page.locator('[data-testid="command-deck"]').getByText("KIRA-9", { exact: true }).first(),
	).toBeVisible();
	// Quick Start dealt exactly 2 sectors to each player.
	await expect(page.locator('[data-owner="p0"]')).toHaveCount(2);
	await expect(page.locator('[data-owner="p1"]')).toHaveCount(2);
	expect(errors).toEqual([]);
});

test("help opens from setup and returns without starting a game", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/");
	await page.getByTestId("setup-help").click();
	await expect(page.getByText("HOW TO PLAY")).toBeVisible();
	await expect(page.getByText("Objective & Victory")).toBeVisible();
	await expect(page.getByRole("heading", { name: "COSMIC ANOMALY DECK" })).toBeVisible();
	await page.getByTestId("help-back").click();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	expect(errors).toEqual([]);
});

test("help opens from the board HUD without disturbing the turn", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/?dice=1,2");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	await page.getByRole("button", { name: "HELP" }).click();
	await expect(page.getByText("HOW TO PLAY")).toBeVisible();
	await page.getByTestId("help-back").click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
	expect(errors).toEqual([]);
});

test("modifiers are off by default and player count expands seats", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("player-name-1")).toBeVisible();
	await expect(page.getByTestId("player-name-2")).toBeHidden();
	await page.getByRole("button", { name: "4 PLAYERS" }).click();
	await expect(page.getByTestId("player-name-3")).toBeVisible();
	await expect(page.getByTestId("modifier-turn-limit")).toHaveAttribute("data-state", "unchecked");
	expect(errors).toEqual([]);
});
