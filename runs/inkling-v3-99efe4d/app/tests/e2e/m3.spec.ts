import { expect, test } from "@playwright/test";
import { collectErrors, dismissOnLandingDialogs, startGame } from "./helpers";

/**
 * Milestone 3 — Space Twists, Cards & Speed Modes.
 *
 * Setup screen (player cards, modifiers, names), Help screens from both the
 * Setup and the board, turn-handoff banner, card dialog presentation, and the
 * Quick Start deal. Expected values come from the seeded engine replay where
 * it matters; everything else is structural.
 */

test("setup screen renders player cards and the three Fast-Pace Modifiers", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/?seed=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	// Player cards for the default 2-player selection + modifier rows.
	await expect(page.getByTestId("player-card-0")).toBeVisible();
	await expect(page.getByTestId("player-card-1")).toBeVisible();
	await expect(page.getByTestId("mod-quickStart")).toBeVisible();
	await expect(page.getByTestId("mod-turnLimit")).toBeVisible();
	await expect(page.getByTestId("mod-hostileTakeover")).toBeVisible();

	// Names, colors, icons are editable.
	await page.getByTestId("player-name-0").fill("Zephyr");
	await expect(page.getByTestId("player-name-0")).toHaveValue("Zephyr");
	await page.getByTestId("player-color-0-2").click();
	await expect(page.getByTestId("player-color-0-2")).toHaveAttribute("data-active", "true");
	await page.getByTestId("player-icon-0-Orbit").click();
	await expect(page.getByTestId("player-icon-0-Orbit")).toHaveAttribute("data-active", "true");

	// Clicking a player count re-renders the player grid at that count.
	await page.getByTestId("count-option-4").click();
	await expect(page.getByTestId("player-card-3")).toBeVisible();

	await expect(page.getByTestId("setup-help-button")).toBeVisible();
	await expect(page.getByTestId("start-button")).toBeVisible();

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("help is reachable from the Setup screen and closes via Escape", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/?seed=1");
	await page.getByTestId("setup-help-button").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();
	await expect(page.getByTestId("help-section-objective")).toBeVisible();
	await expect(page.getByTestId("help-section-turn")).toBeVisible();
	await expect(page.getByTestId("help-section-special")).toBeVisible();
	await expect(page.getByTestId("help-section-economy")).toBeVisible();
	await expect(page.getByTestId("help-section-cards")).toBeVisible();
	await expect(page.getByTestId("help-section-modifiers")).toBeVisible();
	await expect(page.getByTestId("help-section-controls")).toBeVisible();

	await page.keyboard.press("Escape");
	await expect(page.getByTestId("help-screen")).not.toBeVisible();

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("help is reachable from the board header", async ({ page }) => {
	const errors = collectErrors(page);
	await startGame(page, 44, 2);
	await page.getByTestId("help-button").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();
	await page.getByTestId("help-close-button").click();
	await expect(page.getByTestId("help-screen")).not.toBeVisible();

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("Quick Start deals 2 unowned properties to each player at game start", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/?seed=10");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("count-option-2").click();
	await page.getByTestId("quickstart-toggle").click();
	await expect(page.getByTestId("quickstart-toggle")).toHaveAttribute("data-state", "checked");
	await page.getByTestId("start-button").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// 2 players × 2 dealt properties = exactly 4 owned tiles with unique owners.
	const chips = await page.locator(".tile-owner-chip").all();
	expect(chips).toHaveLength(4);
	const chips1 = await page.locator(".tile-owner-chip", { hasText: "P1" }).count();
	const chips2 = await page.locator(".tile-owner-chip", { hasText: "P2" }).count();
	expect(chips1).toBe(2);
	expect(chips2).toBe(2);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("turn handoff: banner appears with the next player's identity", async ({ page }) => {
	const errors = collectErrors(page);
	await startGame(page, 44, 2);
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("turn-banner")).toBeVisible({ timeout: 5_000 });
	await expect(page.getByTestId("turn-banner-name")).toHaveText("Player 2's turn");
	await expect(page.getByTestId("turn-banner-round")).toHaveText("Round 1");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("card draw presents the drawn card, then the landing settles", async ({ page }) => {
	const errors = collectErrors(page);
	// Seed 3: T2 P2 lands on 4 (Cosmic Anomaly) → Solar Flare card.
	await startGame(page, 3, 2);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	// T1 lands on unowned 6 → buy prompt; pass it through.
	await dismissOnLandingDialogs(page);
	await page.getByTestId("end-turn-button").click();
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});

	await expect(page.getByTestId("card-dialog")).toBeVisible();
	await expect(page.getByTestId("card-summary")).toContainText("Pay 25 CR per Outpost");

	await page.getByTestId("card-continue-button").click();
	await expect(page.getByTestId("card-dialog")).not.toBeVisible();
	// Landing on a card space triggers no buy / upgrade dialog — controls unlock.
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	await expect(page.getByTestId("buy-dialog")).not.toBeVisible();
	await expect(page.getByTestId("upgrade-dialog")).not.toBeVisible();
	await expect(page.getByTestId("hud-log")).toContainText("Solar Flare");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});
