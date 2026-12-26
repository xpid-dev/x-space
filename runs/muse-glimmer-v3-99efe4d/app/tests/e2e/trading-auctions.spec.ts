import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

const dialog = (page: Page) => page.locator('[role="dialog"][data-state="open"]');

/** Launch and land Nova on Venus (space 2, ¢80) via 1+1. */
async function landOnVenus(page: Page) {
	await page.goto("/?dice=1,1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await expect(dialog(page)).toBeVisible();
}

test("passing on a buy opens an Orbital Auction and the high bidder wins", async ({ page }) => {
	const errors = await collectErrors(page);
	await landOnVenus(page);
	await dialog(page).getByRole("button", { name: /Pass/i }).click();
	// Auction starts with Vega (next player); bid the opening ¢8.
	await expect(dialog(page)).toContainText(/Orbital Auction/i);
	await expect(dialog(page).getByTestId("auction-bid")).toBeVisible();
	await dialog(page).getByTestId("auction-bid").click();
	await expect(page.getByText(/Vega bids ¢8/)).toBeVisible();
	// Nova outbids with the quick increment (¢18), Vega drops out.
	await dialog(page).getByTestId("auction-bid").click();
	await dialog(page).getByTestId("auction-drop").click();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "0");
	await expect(page.getByText(/Nova won the auction for Venus for ¢18/i)).toBeVisible();
	await expect(page.getByRole("button", { name: /End Turn/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("an all-pass auction leaves the space unowned", async ({ page }) => {
	const errors = await collectErrors(page);
	await landOnVenus(page);
	await dialog(page).getByRole("button", { name: /Pass/i }).click();
	await expect(dialog(page)).toContainText(/Orbital Auction/i);
	await dialog(page).getByTestId("auction-drop").click();
	await expect(dialog(page)).toHaveCount(0);
	await expect(page.locator('[data-space-name="Venus"]')).not.toHaveAttribute("data-owner", "0");
	await expect(page.getByRole("button", { name: /End Turn/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("a human trade offer can be accepted atomically", async ({ page }) => {
	const errors = await collectErrors(page);
	// Nova buys Venus; Vega buys Mars (3+2=5 from Earth).
	await page.goto("/?dice=1,1;3,2");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await dialog(page).getByRole("button", { name: /Buy/i }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await dialog(page).getByRole("button", { name: /Buy/i }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	// Back on Nova's turn: give Venus, take ¢60.
	await page.getByTestId("trade-button").click();
	await dialog(page).getByTestId("trade-recipient-1").click();
	await dialog(page).getByTestId("trade-give-2").click();
	await dialog(page).getByTestId("trade-take-credits").fill("60");
	await dialog(page).getByTestId("trade-submit").click();
	await expect(dialog(page)).toContainText(/Trade Offer/i);
	await dialog(page).getByTestId("trade-accept").click();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "1");
	await expect(page.getByText(/Nova · ¢1480/i)).toBeVisible();
	expect(errors).toEqual([]);
});

test("a human trade offer can be declined without changes", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/?dice=1,1;3,2");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await dialog(page).getByRole("button", { name: /Buy/i }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await dialog(page).getByRole("button", { name: /Buy/i }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	await page.getByTestId("trade-button").click();
	await dialog(page).getByTestId("trade-recipient-1").click();
	await dialog(page).getByTestId("trade-give-2").click();
	await dialog(page).getByTestId("trade-take-credits").fill("60");
	await dialog(page).getByTestId("trade-submit").click();
	await dialog(page).getByTestId("trade-decline").click();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "0");
	await expect(page.getByText(/Nova · ¢1420/i)).toBeVisible();
	expect(errors).toEqual([]);
});

test("an AI Pilot evaluates a trade offer deterministically", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.addInitScript(() => localStorage.setItem("x-space:ai-speed:v1", "fast"));
	await page.goto("/?dice=1,1;1,1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /AI Pilot for player 2/i }).click();
	await page.getByRole("button", { name: /^Aggressive for player 2$/i }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await dialog(page).getByRole("button", { name: /Buy/i }).click();
	// Offer Venus (¢80) for ¢60 — fair value, Aggressive accepts.
	await page.getByTestId("trade-button").click();
	await dialog(page).getByTestId("trade-recipient-1").click();
	await dialog(page).getByTestId("trade-give-2").click();
	await dialog(page).getByTestId("trade-take-credits").fill("60");
	await dialog(page).getByTestId("trade-submit").click();
	await expect(page.getByText(/Vega accepted the trade/i)).toBeVisible();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "1");
	expect(errors).toEqual([]);
});

test("mid-auction reload restores the auction", async ({ page }) => {
	const errors = await collectErrors(page);
	await landOnVenus(page);
	await dialog(page).getByRole("button", { name: /Pass/i }).click();
	await dialog(page).getByTestId("auction-bid").click();
	await expect(page.getByText(/Vega bids ¢8/)).toBeVisible();
	await page.reload();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeVisible();
	await page.getByRole("button", { name: /Resume Game/i }).click();
	await expect(dialog(page)).toContainText(/Orbital Auction/i);
	await dialog(page).getByTestId("auction-bid").click();
	await dialog(page).getByTestId("auction-drop").click();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "0");
	expect(errors).toEqual([]);
});

test("mid-trade reload restores the review dialog", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/?dice=1,1;3,2");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await dialog(page).getByRole("button", { name: /Buy/i }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await dialog(page).getByRole("button", { name: /Buy/i }).click();
	await page.getByRole("button", { name: /End Turn/i }).click();
	await page.getByTestId("trade-button").click();
	await dialog(page).getByTestId("trade-recipient-1").click();
	await dialog(page).getByTestId("trade-give-2").click();
	await dialog(page).getByTestId("trade-take-credits").fill("60");
	await dialog(page).getByTestId("trade-submit").click();
	await expect(dialog(page)).toContainText(/Trade Offer/i);
	await page.reload();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeVisible();
	await page.getByRole("button", { name: /Resume Game/i }).click();
	await expect(dialog(page)).toContainText(/Trade Offer/i);
	await dialog(page).getByTestId("trade-accept").click();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "1");
	expect(errors).toEqual([]);
});
