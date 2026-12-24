import { expect, type Page, test } from "@playwright/test";
import { endTurn, expectCredits, token, trackErrors } from "./helpers";

/**
 * Card E2E (Milestone 3) against the built preview, at desktop and mobile.
 *
 * Determinism seams: `?dice=…` forces die faces and `?cards=…` forces the
 * exact card drawn per card-space landing (ids must match the deck being
 * drawn). The draw happens at prompt time — the dialog is the reveal — and
 * Continue applies the effect through the engine, after which landing prompts
 * re-derive. Every assertion is a web-first check of settled DOM state.
 */

async function startMatch(page: Page, dice: string, cards: string): Promise<string[]> {
	const errors = trackErrors(page);
	const qs = new URLSearchParams({ dice, cards });
	await page.goto(`/?${qs.toString()}`);
	await expect(page.getByTestId("setup")).toBeVisible();
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

test("the draw dialog reveals the card and Continue applies its effect", async ({ page }) => {
	// P0 rolls [2,2] → space 4 (Cosmic Anomaly) → Stardust Windfall (+¢120).
	const errors = await startMatch(page, "2,2", "stardust-windfall");
	await page.getByTestId("roll").click();

	const dialog = page.locator('[data-testid="card-dialog"][data-state="open"]');
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText(/Stardust Windfall/i);
	await expect(dialog).toContainText(/Cosmic Anomaly/i);
	await expectCredits(page, 0, 1500); // effect not applied until Continue

	await page.getByTestId("card-continue").click();
	await expectCredits(page, 0, 1620);
	// Exit-transition contention guard: End Turn is reachable immediately after
	// the dialog resolves (only data-state="open" dialogs are counted visible).
	await expect(page.getByTestId("end-turn")).toBeVisible();
	await endTurn(page);
	await expect(page.getByTestId("turn-banner")).toContainText(/Player 2/i);

	expect(errors).toEqual([]);
});

test("Escape Thrusters are kept, then burn for a free Black Hole exit", async ({ page }) => {
	// P0 [5,6] → 11 (Subspace Transmission) → Escape Thrusters (kept). P1 [1,2] →
	// 3 (galaxy, passed). P0 [1,2] → 11+3 = 14 (Black Hole) → thruster burns,
	// ship sails past untrapped.
	const errors = await startMatch(page, "5,6,1,2,1,2", "escape-thrusters-a");
	await page.getByTestId("roll").click();
	await expect(page.locator('[data-testid="card-dialog"][data-state="open"]')).toContainText(
		/Escape Thrusters/i,
	);
	await page.getByTestId("card-continue").click();
	await expect(page.getByTestId("thrusters")).toContainText("×1");

	await endTurn(page); // P1's turn (galaxy → Buy dialog declined by helper)
	await page.getByTestId("roll").click();
	await endTurn(page); // back to P0

	await page.getByTestId("roll").click(); // [1,2] → 14
	await expect(token(page, 0)).toHaveAttribute("data-space", "14");
	await expect(token(page, 0)).toHaveAttribute("data-trapped", "false");
	await expect(page.getByTestId("thrusters")).toHaveCount(0);

	expect(errors).toEqual([]);
});

test("Gravity Surge traps the ship at the Black Hole", async ({ page }) => {
	// P0 [2,2] → 4 → Gravity Surge → straight to the Event Horizon.
	const errors = await startMatch(page, "2,2", "gravity-surge");
	await page.getByTestId("roll").click();
	await expect(page.locator('[data-testid="card-dialog"][data-state="open"]')).toContainText(
		/Gravity Surge/i,
	);
	await page.getByTestId("card-continue").click();
	await expect(token(page, 0)).toHaveAttribute("data-space", "14");
	await expect(token(page, 0)).toHaveAttribute("data-trapped", "true");
	await expect(page.locator(".hud-trap")).toContainText(/Event Horizon/i);

	expect(errors).toEqual([]);
});

test("Subspace Transmission draws resolve economy cards", async ({ page }) => {
	// P0 [2,4] → 6? No: 2+4=6 is Phobos. Use [1,4]=5? Also a property.
	// Space 11 is Subspace Transmission: P0 [3,4] → 7 is a wormhole… instead
	// park nobody and roll [2,2]→4 (anomaly). For transmission, use positions
	// via dice only: P0 [5,6]=11 → Subspace Transmission → Mining Dividend.
	const errors = await startMatch(page, "5,6", "mining-dividend");
	await page.getByTestId("roll").click(); // 5+6 = 11 → Subspace Transmission
	const dialog = page.locator('[data-testid="card-dialog"][data-state="open"]');
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText(/Mining Dividend/i);
	await expect(dialog).toContainText(/Subspace Transmission/i);
	await page.getByTestId("card-continue").click();
	await expectCredits(page, 0, 1600);

	expect(errors).toEqual([]);
});
