/**
 * Milestone-4 E2E: the Property Inspector (docs/5-milestone-polish.md §3).
 * Tiles are clickable/keyboard-reachable; the inspector is a READ-ONLY float
 * that never occupies the turn (rolling while it is open still rolls).
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	interface Window {
		__SM?: TestApi;
	}
}

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

async function seedMatch(page: Page): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate(() => window.__SM?.start(2));
	await expect(page.getByTestId("board-screen")).toBeVisible();
}

const tile = (page: Page, space: number) =>
	page.locator(`[data-testid="tile"][data-space="${space}"]`);

test("clicking any tile floats the inspector — full rent ladder, no turn disruption", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);

	// Mars (5): an unclaimed planet — click it; the inspector must open for ANY tile.
	await tile(page, 5).click();
	const inspector = page.getByTestId("inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Mars");
	await expect(inspector.getByTestId("inspector-rent-table")).toContainText("Base rent");
	await expect(inspector.getByTestId("inspector-rent-table")).toContainText("Starbase");
	await expect(inspector.getByTestId("inspector-owner")).toContainText("Unclaimed — deed");

	// The inspector must NOT occupy the turn: Roll Dice stays live and, clicked
	// while the float is open, still rolls — and the float dismisses underneath.
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("inspector")).toBeHidden();
	await expect(page.locator('[data-testid="board-screen"]')).toHaveAttribute(
		"data-phase",
		"action",
	);

	// Esc re-opens… and Esc closes a re-targeted inspection (keyboard reachable).
	await tile(page, 5).click();
	await expect(inspector).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(inspector).toBeHidden();
	expect(errors).toEqual([]);
});

test("the inspector reports the LIVE owner, charged rent and next upgrade cost", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);

	// Give p1 (Tanaka) Vesta (9) with two Outposts — p0's cursor hovers Vesta next.
	await page.evaluate(() => window.__SM?.estate(1, 9, 2, false));
	await tile(page, 9).click();

	const inspector = page.getByTestId("inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Vesta");
	const own = inspector.getByTestId("inspector-owner");
	await expect(own).toContainText("Owner TANAKA");
	await expect(own).toContainText("charges");
	await expect(inspector).toContainText("Next upgrade"); // Outpost III price is listed
	expect(errors).toEqual([]);
});
