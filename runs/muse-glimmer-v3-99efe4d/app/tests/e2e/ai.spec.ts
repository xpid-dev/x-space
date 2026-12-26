import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Configure seat 2 as an AI Pilot with the given profile and launch. */
async function launchWithAi(page: Page, profile: "Conservative" | "Aggressive" = "Aggressive") {
	await page.getByRole("button", { name: /AI Pilot for player 2/i }).click();
	await page.getByRole("button", { name: new RegExp(`^${profile} for player 2$`, "i") }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
}

test("setup offers per-seat Human / AI Pilot with strategy profiles", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByRole("button", { name: /AI Pilot for player 1/i })).toBeVisible();
	await page.getByRole("button", { name: /AI Pilot for player 1/i }).click();
	await expect(page.getByRole("button", { name: /^Conservative for player 1$/i })).toBeVisible();
	await expect(page.getByRole("button", { name: /^Aggressive for player 1$/i })).toBeVisible();
	await page.getByRole("button", { name: /^Aggressive for player 1$/i }).click();
	await expect(page.getByText(/Spends down to a thin reserve/i)).toBeVisible();
	expect(errors).toEqual([]);
});

test("an AI Pilot takes a real turn after the human ends theirs", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.addInitScript(() => localStorage.setItem("x-space:ai-speed:v1", "fast"));
	await page.goto("/?dice=1,1;3,2");
	await launchWithAi(page, "Aggressive");
	// Human Nova: 1+1=2 → Venus (buy). Then End Turn hands play to AI Vega.
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	const dialog = page.locator('[role="dialog"][data-state="open"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: /Buy/i }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	// AI Vega rolls 3+2=5 → Mars (¢100); Aggressive buys it and ends the turn.
	await expect(page.locator('[data-space-name="Mars"]')).toHaveAttribute("data-owner", "1");
	await expect(page.getByText(/Vega bought Mars/i)).toBeVisible();
	// Turn returns to the human with controls re-enabled.
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("AI Speed toggle persists across reload", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.locator('[data-testid="ai-speed"]')).toBeVisible();
	await page
		.locator('[data-testid="ai-speed"]')
		.getByRole("button", { name: /AI Fast/i })
		.click();
	await expect(page.locator('[data-testid="ai-speed"]')).toHaveAttribute("data-mode", "fast");
	await page.reload();
	// Reload offers Resume; launch a fresh match to inspect the HUD.
	await page
		.getByRole("button", { name: /Start New Game/i })
		.click()
		.catch(() => {});
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.locator('[data-testid="ai-speed"]')).toHaveAttribute("data-mode", "fast");
	expect(errors).toEqual([]);
});

test("legacy v1 save migrates to v3 with all-Human seats", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.addInitScript(() => {
		localStorage.setItem(
			"x-space:save:v1",
			JSON.stringify({
				version: 1,
				game: {
					players: [
						{
							id: 0,
							name: "Nova",
							color: "#22d3ee",
							icon: "rocket",
							position: 2,
							credits: 1420,
							inBlackHole: false,
							blackHoleTurns: 0,
							bankrupt: false,
							heldCards: [],
						},
						{
							id: 1,
							name: "Vega",
							color: "#f472b6",
							icon: "satellite",
							position: 0,
							credits: 1500,
							inBlackHole: false,
							blackHoleTurns: 0,
							bankrupt: false,
							heldCards: [],
						},
					],
					currentPlayerIndex: 0,
					dice: null,
					properties: { 2: { ownerId: 0, tier: 0, mortgaged: false } },
					decks: {
						anomaly: { draw: ["plasma-bloom"], discard: [] },
						transmission: { draw: ["mining-dividend"], discard: [] },
					},
					modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
					round: 1,
				},
				pendingAction: null,
				pendingDebt: null,
				pendingCardId: null,
			}),
		);
	});
	await page.goto("/");
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeVisible();
	await page.getByRole("button", { name: /Resume Game/i }).click();
	await expect(page.locator('span[data-player="0"]')).toHaveAttribute("data-space", "2");
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "0");
	await expect(page.getByText(/Nova · ¢1420/i)).toBeVisible();
	// The next auto-save writes v3 and the legacy key is gone.
	await page.reload();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeVisible();
	const keys = await page.evaluate(() => Object.keys(localStorage));
	expect(keys).toContain("x-space:save:v3");
	expect(keys).not.toContain("x-space:save:v1");
	expect(errors).toEqual([]);
});

test("reload during an All-AI match is error-free and resumable", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.addInitScript(() => localStorage.setItem("x-space:ai-speed:v1", "fast"));
	await page.goto("/?dice=2,3;1,4;2,2");
	await page.getByRole("button", { name: /AI Pilot for player 1/i }).click();
	await page.getByRole("button", { name: /AI Pilot for player 2/i }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await page.reload();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeVisible();
	expect(errors).toEqual([]);
});

test("reduced motion steps AI turns instantly", async ({ page, browser }) => {
	const errors = await collectErrors(page);
	const context = await browser.newContext({ reducedMotion: "reduce" });
	const rmPage = await context.newPage();
	rmPage.on("pageerror", (err) => errors.push(err.message));
	rmPage.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await rmPage.addInitScript(() => localStorage.setItem("x-space:ai-speed:v1", "normal"));
	await rmPage.goto("http://127.0.0.1:4173/?dice=1,1;3,2");
	await rmPage.getByRole("button", { name: /AI Pilot for player 2/i }).click();
	await rmPage.getByRole("button", { name: /Launch Match/i }).click();
	await rmPage.getByRole("button", { name: /Roll Dice/i }).click();
	const dialog = rmPage.locator('[role="dialog"][data-state="open"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: /Buy/i }).click();
	await rmPage.getByRole("button", { name: /End Turn/i }).click();
	// With reduced motion the AI steps at delay 0: Vega reaches Mars promptly.
	await expect(rmPage.locator('[data-space-name="Mars"]')).toHaveAttribute("data-owner", "1");
	await context.close();
	expect(errors).toEqual([]);
});
