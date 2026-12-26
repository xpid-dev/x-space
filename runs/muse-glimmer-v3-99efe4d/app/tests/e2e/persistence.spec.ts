import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Launch with a queued roll onto Mercury (1+1=2 spaces → space 2, Venus ¢80). */
async function launchToVenus(page: Page) {
	await page.goto("/?dice=1,1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	// Buy offer for Venus (space 2) opens after the animation settles.
	const dialog = page.locator('[role="dialog"][data-state="open"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: /Buy/i }).click();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "0");
}

test("reload offers Resume and restores position, credits, and ownership", async ({ page }) => {
	const errors = await collectErrors(page);
	await launchToVenus(page);
	await page.reload();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeVisible();
	await expect(page.getByText(/Match in progress/i)).toBeVisible();
	await page.getByRole("button", { name: /Resume Game/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await expect(page.locator('span[data-player="0"]')).toHaveAttribute("data-space", "2");
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "0");
	// 1500 − 80 (Venus) = ¢1420 shown in the player badge.
	await expect(page.getByText(/Nova · ¢1420/i)).toBeVisible();
	expect(errors).toEqual([]);
});

test("Start New Game discards the saved match", async ({ page }) => {
	await launchToVenus(page);
	await page.reload();
	await expect(page.getByRole("button", { name: /Start New Game/i })).toBeVisible();
	await page.getByRole("button", { name: /Start New Game/i }).click();
	// Resume card is gone; a fresh launch starts on Earth with full credits.
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeHidden();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.locator('span[data-player="0"]')).toHaveAttribute("data-space", "0");
	await expect(page.locator('[data-space-name="Venus"]')).not.toHaveAttribute("data-owner", "0");
});

test("reload mid-animation restores the pre-roll state, not an unresolved landing", async ({
	page,
}) => {
	// Regression (M4 R2 REV-2): the save $effect fired on the settled
	// engine state assigned before the ship animation, persisting a
	// position whose buy offer had not been resolved yet. With a
	// 10s/step animation the roll is deterministically still in flight,
	// so the save must still show the pre-roll position with no pending
	// action, and a reload must resume there — not on space 12 with the
	// Jupiter offer silently gone.
	const errors = await collectErrors(page);
	await page.goto("/?dice=6,6&anim-ms=10000");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	const saved = await page.evaluate(() =>
		JSON.parse(localStorage.getItem("x-space:save:v3") ?? "null"),
	);
	expect(saved?.game?.players[0]?.position).toBe(0);
	expect(saved?.pendingAction).toBeNull();
	expect(saved?.pendingDebt).toBeNull();
	expect(saved?.pendingCardId).toBeNull();
	await page.reload();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeVisible();
	await page.getByRole("button", { name: /Resume Game/i }).click();
	await expect(page.locator('span[data-player="0"]')).toHaveAttribute("data-space", "0");
	await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("corrupt pendingTrade space index falls back to Setup without crashing", async ({ page }) => {
	// Regression (M7 REV-1/QA-1): parsePendingTrade used to cast raw JSON
	// and call spaceAt(999), throwing RangeError out of loadSave.
	const errors = await collectErrors(page);
	await launchToVenus(page);
	await page.evaluate(() => {
		const saved = JSON.parse(localStorage.getItem("x-space:save:v3") ?? "null");
		saved.pendingTrade = {
			proposerId: 0,
			recipientId: 1,
			proposerGives: { credits: 0, spaces: [999], thrusters: 0 },
			recipientGives: { credits: 60, spaces: [], thrusters: 0 },
		};
		localStorage.setItem("x-space:save:v3", JSON.stringify(saved));
	});
	await page.reload();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeHidden();
	await expect(page.getByRole("button", { name: /Launch Match/i })).toBeVisible();
	expect(errors).toEqual([]);
});

test("restored auction with current bidder as high bidder is rejected, not soft-locked", async ({
	page,
}) => {
	// Regression (M7 REV-2/QA-2): index 0 = player 1, the high bidder,
	// so Bid rejects as high bidder and Drop rejects as high bidder.
	const errors = await collectErrors(page);
	await launchToVenus(page);
	await page.evaluate(() => {
		const saved = JSON.parse(localStorage.getItem("x-space:save:v3") ?? "null");
		saved.pendingAuction = {
			spaceIndex: 1,
			listPrice: 60,
			currentBid: 6,
			highBidderId: 1,
			participants: [1, 0],
			currentBidderIndex: 0,
			dropped: [],
			originatingPlayerId: 0,
		};
		localStorage.setItem("x-space:save:v3", JSON.stringify(saved));
	});
	await page.reload();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeHidden();
	await expect(page.getByRole("button", { name: /Launch Match/i })).toBeVisible();
	expect(errors).toEqual([]);
});

test("corrupt save falls back to plain Setup without errors", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.addInitScript(() => {
		localStorage.setItem("x-space:save:v1", "{corrupt");
	});
	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await expect(page.getByRole("button", { name: /Resume Game/i })).toBeHidden();
	await expect(page.getByRole("button", { name: /Launch Match/i })).toBeVisible();
	expect(errors).toEqual([]);
});
