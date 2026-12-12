import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 4 — Property Inspector (clicking any board tile).
 *
 * The inspector is passive: it never rolls, builds, or ends the turn —
 * it only explains the tile.
 */

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		try {
			localStorage.clear();
		} catch {}
	});
});

const collectErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
};

test("clicking a property tile opens the inspector without disrupting the turn", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.goto("/");

	const logBefore = (await page.getByTestId("activity-log").textContent())?.trim() ?? "";

	// Click Venus (Space 2, an Inner Rock property).
	await page.locator("[data-space='2']").first().click();

	const inspector = page.getByTestId("space-inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Venus");
	await expect(inspector).toContainText("120 CR");
	await expect(page.getByTestId("rent-table")).toBeVisible();
	await expect(page.getByTestId("rent-table")).toContainText("Outpost 1");
	await expect(page.getByTestId("rent-table")).toContainText("Starbase");
	await expect(inspector).toContainText("Unowned");

	// The active turn is untouched: same log, no turn change, dice button intact.
	const logAfter = (await page.getByTestId("activity-log").textContent())?.trim() ?? "";
	expect(logAfter).toBe(logBefore);
	await expect(page.getByTestId("roll-dice-button")).toBeEnabled();

	// Outside click closes the popover.
	await page.locator("header").getByText("SPACE MONOPOLY").first().click();
	await expect(inspector).toHaveCount(0);

	expect(errors).toEqual([]);
});

test("clicking a card space and a corner space both open the inspector", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");

	await page.locator("[data-space='4']").first().click(); // Cosmic Anomaly
	await expect(page.getByTestId("space-inspector")).toContainText("Card Space");
	await expect(page.getByTestId("space-inspector")).toContainText("Cosmic Anomaly");

	await page.locator("[data-space='14']").first().click(); // Black Hole
	await expect(page.getByTestId("space-inspector")).toContainText("Black Hole");
	await expect(page.getByTestId("space-inspector")).toContainText("doubles");

	// Clicking the inspector itself (the popover content) keeps it open.
	await page.getByTestId("space-inspector").click();
	await expect(page.getByTestId("space-inspector")).toBeVisible();

	expect(errors).toEqual([]);
});

test("clicking an owned property shows the owner and current rent", async ({ page }) => {
	const errors = collectErrors(page);

	// Deterministic dice — the first roll (2) lands P1 on Venus (Space 2).
	await page.addInitScript(() => {
		const values = [
			...Array(30).fill(0.5),
			...([[1, 1]] as [number, number][]).flatMap(([d1, d2]) => [
				(d1 - 1) / 6 + 0.01,
				(d2 - 1) / 6 + 0.01,
			]),
		];
		let i = 0;
		window.Math.random = () => values[i++ % values.length];
	});

	await page.goto("/");

	await page.getByTestId("roll-dice-button").click();

	// Pending buy dialog on Venus — purchase it.
	const buy = page.getByTestId("buy-property-button");
	await expect(buy).toBeVisible({ timeout: 5000 });
	await buy.click();

	// The owner badge must appear on Venus.
	const badge = page.locator("[data-space='2'] [data-owner-badge]");
	await expect(badge).toBeVisible({ timeout: 5000 });

	// Click Venus → inspector shows the owner and the current rent.
	await badge.first().click();
	await expect(page.getByTestId("space-inspector")).toBeVisible();
	await expect(page.getByTestId("space-inspector")).toContainText("Player 1");
	await expect(page.getByTestId("space-inspector")).toContainText("Rent collected");

	expect(errors).toEqual([]);
});
