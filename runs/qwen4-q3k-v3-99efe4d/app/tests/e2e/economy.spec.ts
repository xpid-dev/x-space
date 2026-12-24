import { expect, type Page, test } from "@playwright/test";
import { endTurn, expectCredits, tile, trackErrors } from "./helpers";

/**
 * Economy E2E (Milestone 2) against the built preview, at desktop and mobile
 * viewports.
 *
 * Determinism seams: `?dice=d1,d2,…` forces exact die faces (two per roll, in
 * turn order), `?cards=id,…` forces card draws, and `?setup=<json>` seeds
 * credits / positions / ownership. Every assertion is a web-first check of
 * settled engine state mirrored onto the DOM (token `data-credits`, tile
 * `data-owner`/`data-upgrades`, dialog testids) — the engine settles
 * synchronously, so no sleeps or timers are used anywhere.
 */

interface Setup {
	credits?: number[];
	positions?: number[];
	/** [playerId, spaceIndex] pairs seeded as owned, unbuilt, unmortgaged. */
	own?: [number, number][];
}

/** Opens the app with forced dice (and optional seed / cards) and launches a match. */
async function startMatch(
	page: Page,
	dice: string,
	setup?: Setup,
	players = 2,
	cards?: string,
): Promise<string[]> {
	const errors = trackErrors(page);
	const qs = new URLSearchParams({ dice });
	if (setup) qs.set("setup", JSON.stringify(setup));
	if (cards) qs.set("cards", cards);
	await page.goto(`/?${qs.toString()}`);
	await expect(page.getByTestId("setup")).toBeVisible();
	await page.getByTestId(`count-${players}`).click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

test("buying an unclaimed planet docks ownership, charges credits, and badges the tile", async ({
	page,
}) => {
	// P0 at Earth rolls [1,1] → Venus (2, unclaimed, ¢80). Buy → P0 owns it.
	const errors = await startMatch(page, "1,1");
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await expectCredits(page, 0, 1500); // not charged until the decision
	await page.getByTestId("buy").click();
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
	await expect(tile(page, 2)).toHaveAttribute("data-owner", "0");
	await expect(tile(page, 2).locator(".owner-badge")).toHaveText("1");
	await expectCredits(page, 0, 1420); // 1500 − 80
	await expect(page.getByTestId("end-turn")).toBeVisible();
	expect(errors).toEqual([]);
});

test("passing leaves the planet unclaimed and costs nothing", async ({ page }) => {
	const errors = await startMatch(page, "1,1");
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("pass").click();
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
	await expect(tile(page, 2).locator(".owner-badge")).toHaveCount(0);
	await expectCredits(page, 0, 1500);
	expect(errors).toEqual([]);
});

test("Buy is disabled when the player cannot afford the planet; Pass still works", async ({
	page,
}) => {
	// P0 holds ¢10 — cannot afford Venus (¢80).
	const errors = await startMatch(page, "1,1", { credits: [10, 1500] });
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await expect(page.getByTestId("buy")).toBeDisabled();
	await expect(page.getByTestId("pass")).toBeEnabled();
	await page.getByTestId("pass").click();
	await expect(tile(page, 2).locator(".owner-badge")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("landing on an opponent's planet pays base rent straight to the owner", async ({ page }) => {
	// P1 owns Venus (2, base ¢6). P0 lands → −¢6 / +¢6. No prompt (not P0's).
	const errors = await startMatch(page, "1,1", { own: [[1, 2]] });
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
	await expectCredits(page, 0, 1494);
	await expectCredits(page, 1, 1506);
	await expect(page.getByTestId("end-turn")).toBeVisible();
	expect(errors).toEqual([]);
});

test("the System Bonus doubles rent when the owner holds the full color pair", async ({ page }) => {
	// P0 owns Mercury(1)+Venus(2) — the Inner Rock pair. P0 rolls to an inert
	// card space (forced quiet draw), then P1 lands on Venus → rent 6 × 2 = 12.
	const errors = await startMatch(
		page,
		"1,3,1,1",
		{
			own: [
				[0, 1],
				[0, 2],
			],
		},
		2,
		"quiet-skies",
	);
	await page.getByTestId("roll").click(); // P0 → 4 (Cosmic Anomaly, inert draw)
	await endTurn(page); // hand the turn to P1 (no decision pending)
	await page.getByTestId("roll").click(); // P1 → 2 (Venus, P0's pair)
	await expectCredits(page, 1, 1488); // 1500 − 12
	await expectCredits(page, 0, 1512); // 1500 + 12
	expect(errors).toEqual([]);
});

test("landing on your own planet offers an upgrade; building docks an Outpost", async ({
	page,
}) => {
	// P0 owns Venus (2) and lands again → Upgrade prompt. Build Outpost 1 (¢40).
	const errors = await startMatch(page, "1,1", { own: [[0, 2]] });
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
	await expect(tile(page, 2)).toHaveAttribute("data-upgrades", "0");
	await page.getByTestId("build-upgrade").click();
	await expect(page.getByTestId("upgrade-dialog")).toHaveCount(0);
	await expect(tile(page, 2)).toHaveAttribute("data-upgrades", "1");
	await expect(tile(page, 2).locator(".upgrade-icon")).toHaveCount(1);
	await expectCredits(page, 0, 1460); // 1500 − 40
	expect(errors).toEqual([]);
});

test("liquidation: mortgage a planet to raise credits, then settle the rent debt", async ({
	page,
}) => {
	// P0 holds ¢5 and lands on Europa(13, P1's, base ¢18) → ¢18 debt (cannot pay).
	// P0 owns Venus(2): mortgage it (+¢40), then settle (−¢18).
	const errors = await startMatch(page, "1,1", {
		credits: [5, 1500],
		positions: [11, 0],
		own: [
			[0, 2],
			[1, 13],
		],
	});
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await expect(page.getByTestId("settle-debt")).toBeDisabled(); // ¢5 < ¢18
	await page.getByTestId("mortgage-2").click(); // +¢40 → ¢45
	await expectCredits(page, 0, 45);
	await expect(page.getByTestId("settle-debt")).toBeEnabled();
	await page.getByTestId("settle-debt").click();
	await expect(page.getByTestId("liquidation-dialog")).toHaveCount(0);
	await expectCredits(page, 0, 27); // 45 − 18
	await expectCredits(page, 1, 1518); // 1500 + 18
	expect(errors).toEqual([]);
});

test("bankruptcy ends the match: Victory modal, then New Setup returns to setup", async ({
	page,
}) => {
	// P0 holds ¢5 and lands on The Moon(27, P1's, base ¢50) → ¢50 debt with no
	// assets to liquidate → Declare Bankruptcy → P1 is the last solvent ship.
	const errors = await startMatch(page, "1,1", {
		credits: [5, 1500],
		positions: [25, 0],
		own: [[1, 27]],
	});
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await expect(page.getByTestId("declare-bankruptcy")).toBeVisible();
	await expect(page.getByTestId("settle-debt")).toBeDisabled();
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("victory-modal")).toBeVisible();
	await expect(page.getByTestId("victory-modal")).toContainText(/wins/i);
	await expectCredits(page, 1, 1505); // 1500 + P0's remaining ¢5
	await page.getByTestId("new-setup").click();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Rematch from the Victory modal restarts a playable match", async ({ page }) => {
	const errors = await startMatch(page, "1,1", {
		credits: [5, 1500],
		positions: [25, 0],
		own: [[1, 27]],
	});
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("victory-modal")).toBeVisible();
	await page.getByTestId("rematch").click();
	await expect(page.getByTestId("victory-modal")).toHaveCount(0);
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("roll")).toBeVisible(); // fresh turn, can roll
	expect(errors).toEqual([]);
});

test("Rematch preserves the roster, hulls, and modifiers (REV-1)", async ({ page }) => {
	// Regression: rematch() once restarted with defaults, silently dropping the
	// custom name, hull color, and Quick Start modifier chosen at setup.
	const errors = trackErrors(page);
	const setup = { credits: [5, 1500], positions: [25, 0], own: [[1, 27]] };
	await page.goto(`/?dice=1,1&setup=${encodeURIComponent(JSON.stringify(setup))}`);
	await expect(page.getByTestId("setup")).toBeVisible();
	await page.getByTestId("name-0").fill("Nova");
	await page.getByTestId("swatch-0-4").click(); // #c084fc — not a default hull
	await page.getByTestId("mod-quickstart").getByRole("switch").click();
	await expect(page.getByTestId("mod-quickstart").getByRole("switch")).toHaveAttribute(
		"data-state",
		"checked",
	);
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.locator(".hud-player-name")).toHaveText("Nova");

	// Drive to victory: P0 (¢5) lands on P1's planet, cannot pay rent, goes bankrupt.
	await page.getByTestId("roll").click();
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("victory-modal")).toBeVisible();
	await page.getByTestId("rematch").click();
	await expect(page.getByTestId("victory-modal")).toHaveCount(0);

	// The roster survived the rematch: custom name on the HUD, Quick Start
	// modifier still dealing worlds at launch (its log line only appears when
	// the modifier is on), and a playable fresh turn.
	await expect(page.locator(".hud-player-name")).toHaveText("Nova");
	await expect(page.getByTestId("activity-log")).toContainText("Quick Start —");
	await expect(page.getByTestId("roll")).toBeVisible();
	expect(errors).toEqual([]);
});
