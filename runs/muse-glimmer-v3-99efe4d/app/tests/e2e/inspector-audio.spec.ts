import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page) {
	await page.goto("/?dice=1,1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
}

test("inspector shows rent table and price for an unowned tile, turn undisturbed", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await launch(page);
	await page.locator('[data-space-name="Venus"]').click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Venus");
	await expect(inspector).toContainText("Rent by development");
	await expect(inspector).toContainText("¢80"); // price
	await expect(inspector).toContainText("Unowned");
	// Turn is untouched: Roll Dice still enabled, no dialog opened.
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	await page.keyboard.press("Escape");
	await expect(inspector).toBeHidden();
	expect(errors).toEqual([]);
});

test("inspector shows owner, current rent, and upgrade cost for an owned tile", async ({
	page,
}) => {
	await launch(page);
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	const dialog = page.locator('[role="dialog"][data-state="open"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: /Buy/i }).click();
	await expect(page.locator('[data-space-name="Venus"]')).toHaveAttribute("data-owner", "0");
	await page.locator('[data-space-name="Venus"]').click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Nova");
	await expect(inspector).toContainText("Rent right now: ¢4");
	await expect(inspector).toContainText("Next upgrade: ¢40 Outpost");
});

test("inspector shows a Galaxy rent-by-count table", async ({ page }) => {
	await launch(page);
	await page.locator('[data-space-name="Andromeda"]').click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Rent by unmortgaged Galaxies owned");
	await expect(inspector).toContainText("4 Galaxies");
	await expect(inspector).toContainText("¢400");
});

test("mute toggle flips aria-pressed and persists across reload", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page);
	const mute = page.getByRole("button", { name: /Mute sound|Unmute sound/i });
	await expect(mute).toBeVisible();
	await expect(mute).toHaveAttribute("aria-pressed", "false");
	await mute.click();
	await expect(mute).toHaveAttribute("aria-pressed", "true");
	await expect(mute).toHaveAccessibleName(/Unmute sound/i);
	await page.reload();
	// The board is restored from the auto-save; the mute toggle reads
	// its persisted preference on mount.
	await page.getByRole("button", { name: /Resume Game/i }).click();
	await expect(mute).toHaveAttribute("aria-pressed", "true");
	expect(errors).toEqual([]);
});
