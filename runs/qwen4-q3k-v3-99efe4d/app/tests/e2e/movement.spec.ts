import { expect, type Page, test } from "@playwright/test";
import { endTurn, expectCredits, token, trackErrors } from "./helpers";

/**
 * Movement E2E against the built preview, at desktop and mobile viewports.
 *
 * Determinism seams: `?dice=d1,d2,...` forces exact die faces (consumed two
 * per roll, in turn order) and `?cards=quiet-skies,…` forces inert card draws
 * for Player 2's filler laps over the Cosmic Anomaly space (4). Every
 * assertion is a web-first check of the settled engine state mirrored onto the
 * DOM (`data-space`, `data-credits`, `data-trapped`) — the engine settles
 * synchronously and movement animation never blocks gameplay, so no sleeps
 * are needed anywhere.
 *
 * Filler rolls for Player 2 use [2,2]: from Earth that cycles 4→8→12→16→20→
 * 24→0 and never touches a wormhole or the Black Hole.
 */

/** Inert card draws for filler laps over space 4 (Cosmic Anomaly). */
const QUIET = "quiet-skies,quiet-skies,quiet-skies,quiet-skies";

/** Opens the app with a forced dice script and starts a 2-player match. */
async function startMatch(page: Page, dice: string): Promise<string[]> {
	const errors = trackErrors(page);
	const qs = new URLSearchParams({ dice, cards: QUIET });
	await page.goto(`/?${qs.toString()}`);

	// Setup is the first screen; there is no path that skips it.
	await expect(page.getByTestId("setup")).toBeVisible();
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.locator('[data-player="0"]')).toHaveAttribute("data-space", "0");

	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth + 2,
	);
	expect(overflow).toBe(false);
	return errors;
}

async function roll(page: Page): Promise<void> {
	await page.getByTestId("roll").click();
}

async function expectTrapped(page: Page, id: number, trapped: boolean): Promise<void> {
	await expect(token(page, id)).toHaveAttribute("data-trapped", trapped ? "true" : "false");
}

async function expectSpace(page: Page, id: number, space: number): Promise<void> {
	await expect(token(page, id)).toHaveAttribute("data-space", String(space));
}

test("wrap-around from 26 to 2 pays the Earth Mission Grant exactly once", async ({ page }) => {
	// P0: 12 → 24 → 26 → (26+4=30) → 2 with +200. P1 filler: 4 → 8 → 12.
	const errors = await startMatch(page, "6,6,2,2,6,6,2,2,1,1,2,2,2,2");

	await roll(page);
	await expectSpace(page, 0, 12);
	await expectCredits(page, 0, 1500);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 4);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 24);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 8);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 26);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 12);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 2);
	await expectCredits(page, 0, 1700);

	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 → 21 with no grant, and the next lap pays Earth once", async ({
	page,
}) => {
	// P0: (0+7) → 7 → warp 21, no grant. P1 filler: 4. P0: 21+12=33 → 5, +200.
	const errors = await startMatch(page, "3,4,2,2,6,6");

	await roll(page);
	await expect(page.getByTestId("dice-sum")).toHaveText("7"); // the dice seam was consumed
	await expectSpace(page, 0, 21);
	await expectCredits(page, 0, 1500);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 4);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 5);
	await expectCredits(page, 0, 1700);

	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 → 7 with the grant and never chains", async ({ page }) => {
	// P0: 12 → 16 → (16+5=21) → warp 7 +200. Settles at 7, not re-warped to 21.
	const errors = await startMatch(page, "6,6,2,2,2,2,2,2,3,2");

	await roll(page);
	await expectSpace(page, 0, 12);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 4);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 16);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 8);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 7); // warped — and NOT re-checked back to 21
	await expectCredits(page, 0, 1700);

	expect(errors).toEqual([]);
});

test("Black Hole traps, holds on non-doubles, and releases on doubles", async ({ page }) => {
	// P0: 6 → 14 (trap). Wait turn [1,2]. Escape [5,5] → 14+10 = 24.
	const errors = await startMatch(page, "3,3,2,2,4,4,2,2,1,2,2,2,5,5");

	await roll(page);
	await expectSpace(page, 0, 6);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 4);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 14);
	await expectTrapped(page, 0, true);
	await expect(page.locator(".hud-trap")).toContainText(/Event Horizon/i);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 8);
	await endTurn(page);

	// P0's next turn begins trapped: fuel escape is offered before rolling.
	await expect(page.getByTestId("fuel")).toBeVisible();
	await roll(page); // [1,2] — not doubles: held inside
	await expectSpace(page, 0, 14);
	await expectTrapped(page, 0, true);
	await expect(page.locator(".hud-trap")).toContainText(/turn 1\/3/);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 12);
	await endTurn(page);

	await roll(page); // [5,5] — doubles: escape and move
	await expectSpace(page, 0, 24);
	await expectTrapped(page, 0, false);
	await expectCredits(page, 0, 1500);

	expect(errors).toEqual([]);
});

test("paying fuel frees the ship in place, then a normal roll moves it", async ({ page }) => {
	// P0 traps at 14, pays ¢50 (stays at 14), then rolls [2,3] → 19.
	const errors = await startMatch(page, "3,3,2,2,4,4,2,2,2,3");

	await roll(page);
	await expectSpace(page, 0, 6);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 4);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 14);
	await expectTrapped(page, 0, true);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 1, 8);
	await endTurn(page);

	// P0's turn: pay fuel before rolling — freed in place, then a normal move.
	await page.getByTestId("fuel").click();
	await expectTrapped(page, 0, false);
	await expectCredits(page, 0, 1450);
	await expectSpace(page, 0, 14); // paid, not moved
	await expect(page.getByTestId("fuel")).toHaveCount(0); // no longer trapped

	await roll(page);
	await expectSpace(page, 0, 19);
	await expectCredits(page, 0, 1450);

	expect(errors).toEqual([]);
});

test("trapped turn 3 auto-pays fuel and flings the ship out", async ({ page }) => {
	// P0 traps, waits turns 1 and 2, then [1,2] on turn 3: −¢50, moves to 17.
	const errors = await startMatch(page, "3,3,2,2,4,4,2,2,1,2,2,2,1,2,2,2,1,2");

	await roll(page);
	await expectSpace(page, 0, 6);
	await endTurn(page);

	await roll(page);
	await endTurn(page);

	await roll(page);
	await expectSpace(page, 0, 14);
	await expectTrapped(page, 0, true);
	await endTurn(page);

	await roll(page);
	await endTurn(page);

	await roll(page); // trapped turn 1
	await expectTrapped(page, 0, true);
	await expectSpace(page, 0, 14);
	await endTurn(page);

	await roll(page);
	await endTurn(page);

	await roll(page); // trapped turn 2
	await expectTrapped(page, 0, true);
	await expectSpace(page, 0, 14);
	await endTurn(page);

	await roll(page);
	await endTurn(page);

	await roll(page); // trapped turn 3 → auto-pay + move by 3
	await expectSpace(page, 0, 17);
	await expectTrapped(page, 0, false);
	await expectCredits(page, 0, 1450);

	expect(errors).toEqual([]);
});
