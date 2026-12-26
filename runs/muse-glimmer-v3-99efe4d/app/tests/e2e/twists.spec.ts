import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

function openDialog(page: Page) {
	return page.locator('[role="dialog"][data-state="open"]');
}

function ship(page: Page, id: number) {
	return page.locator(`span[data-player="${id}"]`);
}

async function expectShipAt(page: Page, id: number, space: number) {
	await expect(ship(page, id)).toHaveAttribute("data-space", String(space), { timeout: 5000 });
}

/** Launch with a custom first-player name; other config left at defaults. */
async function launchCustom(page: Page, query: string, name = "Zed") {
	await page.goto(`/?${query}`);
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	const nameInput = page.locator("#player-name-0");
	await nameInput.fill(name);
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
}

test("custom name and icon persist into the match", async ({ page }) => {
	const errors = await collectErrors(page);
	await launchCustom(page, "dice=1,1");
	await expect(page.getByText(/Zed · ¢1500 · #0/)).toBeVisible();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("Quick Start deals 2 free properties per player", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("switch", { name: /Quick Start/i }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await expect(page.locator("[data-owner]")).toHaveCount(4);
	// Free deal: nobody paid for their starting properties.
	await expect(page.getByText(/Nova · ¢1500/)).toBeVisible();
	await expect(page.getByText(/Vega · ¢1500/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("landing on a Cosmic Anomaly opens a card dialog that blocks the turn", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/?dice=2,2");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	// The card may move the ship (e.g. Gravity Surge), so assert the dialog,
	// not a fixed post-draw position.
	await expect(openDialog(page)).toBeVisible();
	await expect(openDialog(page).getByText(/Cosmic Anomaly/)).toBeVisible();
	await expect(page.getByRole("button", { name: /End Turn/i })).toBeDisabled();
	await page.getByRole("button", { name: /^Got it$/ }).click();
	await expect(openDialog(page)).toHaveCount(0);
	await expect(page.getByRole("button", { name: /End Turn/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("Escape dismisses a card dialog without re-drawing", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/?dice=2,2");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await expect(openDialog(page)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(openDialog(page)).toHaveCount(0);
	await expect(page.getByRole("button", { name: /End Turn/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("turn-handoff banner names the next captain after End Turn", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/?dice=3,2");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await page.getByRole("button", { name: /Buy for ¢100/ }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	await expect(page.getByText(/Vega — your turn/i)).toBeVisible();
	expect(errors).toEqual([]);
});

test("Help states mortgaged properties charge no rent", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /How to Play/i }).click();
	await expect(page.getByRole("heading", { name: /HOW TO PLAY/i })).toBeVisible();
	const helpText = (await page.locator("main").textContent()) ?? "";
	// Pins computeLanding/calculateRent: mortgaged landings return {kind:"none"} (no rent),
	// while Galaxies and upgraded properties do charge rent.
	expect(helpText).toContain("Galaxies and upgraded properties still charge normal rent");
	expect(helpText).toContain("mortgaged properties charge no rent");
	expect(helpText).not.toContain("upgraded or mortgaged properties still charge normal rent");
	expect(errors).toEqual([]);
});

test("Setup configuration survives opening Help and returning", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: "4", exact: true }).click();
	await expect(page.locator('input[id^="player-name-"]')).toHaveCount(4);
	await page.locator("#player-name-0").fill("Zed");
	await page.locator("#player-name-3").fill("Lyra X");
	await page
		.locator('[aria-label="Ship color for player 1"]')
		.getByRole("button", { name: "Pink" })
		.click();
	await page
		.locator('[aria-label="Ship icon for player 1"]')
		.getByRole("button", { name: "Comet" })
		.click();
	await page.getByRole("switch", { name: /Quick Start/i }).click();
	await expect(page.getByRole("switch", { name: /Quick Start/i })).toHaveAttribute(
		"aria-checked",
		"true",
	);

	await page.getByRole("button", { name: /How to Play/i }).click();
	await expect(page.getByRole("heading", { name: /HOW TO PLAY/i })).toBeVisible();
	await page.getByRole("button", { name: /^Back$/ }).click();

	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await expect(page.locator('input[id^="player-name-"]')).toHaveCount(4);
	await expect(page.locator("#player-name-0")).toHaveValue("Zed");
	await expect(page.locator("#player-name-3")).toHaveValue("Lyra X");
	await expect(
		page.locator('[aria-label="Ship color for player 1"]').getByRole("button", { name: "Pink" }),
	).toHaveAttribute("aria-pressed", "true");
	await expect(
		page.locator('[aria-label="Ship icon for player 1"]').getByRole("button", { name: "Comet" }),
	).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("switch", { name: /Quick Start/i })).toHaveAttribute(
		"aria-checked",
		"true",
	);

	// The preserved 4-player draft launches a 4-captain match.
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await expect(page.locator('span[data-player="3"]')).toBeVisible();
	await expect(page.getByText(/Zed · ¢1500 · #0/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("Help opens from Setup and returns to Setup", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await page.getByRole("button", { name: /How to Play/i }).click();
	await expect(page.getByRole("heading", { name: /HOW TO PLAY/i })).toBeVisible();
	await expect(page.getByText(/Turn structure/i)).toBeVisible();
	await expect(page.getByText(/Fast-Pace Modifiers/i)).toBeVisible();
	await expect(page.getByText(/Escape Thrusters/i).first()).toBeVisible();
	await page.getByRole("button", { name: /^Back$/ }).click();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	expect(errors).toEqual([]);
});

test("Help opens from the HUD without disturbing the active turn", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/?dice=3,2");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await expectShipAt(page, 0, 5);
	await page.getByRole("button", { name: /Buy for ¢100/ }).click();
	await page.getByRole("button", { name: /^Help$/ }).click();
	await expect(page.getByRole("heading", { name: /HOW TO PLAY/i })).toBeVisible();
	await page.getByRole("button", { name: /^Back$/ }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await expectShipAt(page, 0, 5);
	await expect(page.getByText(/Nova · ¢1400 · #5/)).toBeVisible();
	expect(errors).toEqual([]);
});
