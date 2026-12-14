import { expect, test } from "@playwright/test";
import {
	endTurn,
	expectCredits,
	expectDialog,
	expectNoShipAt,
	expectShipAt,
	launchFromSetup,
	openSetup,
	placePlayer,
	roll,
	trackErrors,
	vegaTurn,
} from "./helpers";

test("ships roll, hop tile-by-tile, and hand off turns", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await launchFromSetup(page, 2);

	// Nova rolls 2+4 = 6 and lands on Phobos; the flight animation runs.
	await roll(page, 2, 4);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "true");
	await expectShipAt(page, 6, 0);
	await expectNoShipAt(page, 0, 0);
	// Phobos is unowned — the Buy prompt must be answered before the turn ends.
	await expectDialog(page, "buy");
	await page.locator('[data-action="pass"]').click();
	await endTurn(page);

	// Vega rolls doubles 3+3 = 6 onto the same tile: the 2×2 sub-grid holds both.
	await roll(page, 3, 3);
	await expectShipAt(page, 6, 1);
	await expect(page.locator('[data-space="6"] [data-player]')).toHaveCount(2);
	await expectDialog(page, "buy");
	await page.locator('[data-action="pass"]').click();
	await endTurn(page);

	expect(errors).toEqual([]);
});

test("wrapping past Earth (26 → 2) pays the mission grant", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await launchFromSetup(page, 2);

	await placePlayer(page, 0, 26);
	await roll(page, 2, 2);
	await expectShipAt(page, 2, 0);
	await expectCredits(page, 0, "1,700");

	expect(errors).toEqual([]);
});

test("Wormhole Alpha (7) flings the ship to Beta (21) with no grant", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await launchFromSetup(page, 2);

	await placePlayer(page, 0, 5);
	await roll(page, 1, 1);
	await expectShipAt(page, 21, 0);
	await expectNoShipAt(page, 7, 0);
	await expectCredits(page, 0, "1,500");

	expect(errors).toEqual([]);
});

test("Wormhole Beta (21) hurls the ship to Alpha (7), past Earth, for the grant", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await launchFromSetup(page, 2);

	await placePlayer(page, 0, 19);
	await roll(page, 1, 1);
	await expectShipAt(page, 7, 0);
	await expectNoShipAt(page, 21, 0);
	await expectCredits(page, 0, "1,700");

	expect(errors).toEqual([]);
});

test("Black Hole: capture, two stranded turns, then the turn-3 auto fuel-purge", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await launchFromSetup(page, 2);

	await placePlayer(page, 0, 12);
	await roll(page, 1, 1); // 12 + 2 = 14 → captured
	await expectShipAt(page, 14, 0);
	await expect(page.locator('[data-panel="0"]')).toContainText("Trapped 0/3");

	await endTurn(page);
	await vegaTurn(page);
	await roll(page, 1, 2); // no doubles → stranded (1/3)
	await expectShipAt(page, 14, 0);
	await expect(page.locator('[data-panel="0"]')).toContainText("Trapped 1/3");
	await endTurn(page);

	await vegaTurn(page);
	await roll(page, 2, 3); // stranded (2/3)
	await expect(page.locator('[data-panel="0"]')).toContainText("Trapped 2/3");
	await endTurn(page);

	await vegaTurn(page);
	await roll(page, 1, 2); // third stranded turn → auto-purge burns 100 CR, ship moves 3
	await expectShipAt(page, 17, 0);
	await expectCredits(page, 0, "1,400");
	await expect(page.locator('[data-panel="0"]')).not.toContainText("Trapped");

	expect(errors).toEqual([]);
});

test("Black Hole: doubles shear the event horizon and free the ship", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await launchFromSetup(page, 2);

	await placePlayer(page, 0, 12);
	await roll(page, 1, 1);
	await expectShipAt(page, 14, 0);

	await endTurn(page);
	await vegaTurn(page);
	await roll(page, 3, 3); // doubles → escape + move 6
	await expectShipAt(page, 20, 0);
	await expectCredits(page, 0, "1,500");
	await expect(page.locator('[data-panel="0"]')).not.toContainText("Trapped");

	expect(errors).toEqual([]);
});

test("Black Hole: manual fuel burn frees the ship before it rolls", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await launchFromSetup(page, 2);

	await placePlayer(page, 0, 12);
	await roll(page, 1, 1);
	await expectShipAt(page, 14, 0);

	await endTurn(page);
	await vegaTurn(page);

	// Fuel button appears only while trapped during the roll phase.
	await expect(page.locator('[data-action="pay-fuel"]')).toBeVisible();
	await page.locator('[data-action="pay-fuel"]').click();
	await expectCredits(page, 0, "1,400");
	await expect(page.locator('[data-panel="0"]')).not.toContainText("Trapped");
	await expect(page.locator('[data-action="pay-fuel"]')).toHaveCount(0);

	await roll(page, 1, 1); // freed ship still rolls this turn
	await expectShipAt(page, 16, 0);

	expect(errors).toEqual([]);
});
