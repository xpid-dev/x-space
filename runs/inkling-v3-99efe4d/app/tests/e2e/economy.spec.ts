import { expect, test } from "@playwright/test";
import { collectErrors, dismissOnLandingDialogs, runScript, startGame } from "./helpers";

/**
 * M2 economy flows — Buy / Pass, automatic rent, Outpost upgrades, and the
 * liquidation → bankruptcy → victory chain. Expected values come from the
 * pure engine replay where it is available (credits after a buy, rent due,
 * and engine-simulated final state); the DOM is only asserted for rendering.
 */

test("buy flow: accepting a purchase applies ownership, tile marker, and credit deduction", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// Seed 44: P1 warps to 7 (no dialog), P2 lands on 6 (Phobos) → Buy dialog.
	await startGame(page, 44, 2);
	await runScript(page, ["roll", "endTurn"]);

	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});

	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await expect(page.getByTestId("buy-confirm-button")).toContainText("160");
	await expect(page.getByTestId("buy-confirm-button")).toBeEnabled();
	await page.getByTestId("buy-confirm-button").click();
	await expect(page.getByTestId("buy-dialog")).not.toBeVisible();

	// Phobos (space 6) now owned by P2; 1000 - 160 = 840.
	await expect(page.getByTestId("tile-6")).toHaveAttribute("data-owner", "1");
	await expect(page.getByTestId("hud-credits")).toContainText("840");
	await expect(page.getByTestId("hud-log")).toContainText("bought");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("rent is collected automatically; credits and the log reflect the transfer", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// Seed 25: P1 lands on 9 (Vesta) and buys; P2 lands on 9 and pays 13 CR.
	await startGame(page, 25, 2);

	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("buy-confirm-button").click();
	await expect(page.getByTestId("hud-credits")).toContainText("885");

	await page.getByTestId("end-turn-button").click();
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});

	// No dialog may appear — the rent is paid automatically.
	await expect(page.getByTestId("buy-dialog")).not.toBeVisible();
	await expect(page.getByTestId("liquidation-dialog")).not.toBeVisible();
	await expect(page.getByTestId("hud-credits")).toContainText("987");
	await expect(page.getByTestId("hud-log")).toContainText("Vesta");
	await expect(page.getByTestId("hud-log")).toContainText("13 CR");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("on-landing upgrade prompt builds an Outpost and refreshes the tile tier", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// Seed 132: T1 P1 → 6 Phobos (buy 160), T2 P2 → 10 Whirlpool,
	// T3 P1 → 17 Sombrero, T4 P2 → 17 Sombrero, T5 P1 → 23 Eris,
	// T6 P2 → 25 (card, no dialog), T7 P1 → 6 Phobos (upgrade dialog).
	await startGame(page, 132, 2);

	// T1 — buy Phobos.
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("buy-confirm-button").click();
	await expect(page.getByTestId("hud-credits")).toContainText("840");
	await page.getByTestId("end-turn-button").click();

	// T2..T6 — dismiss on-landing dialogs (pass / skip) and end the turn.
	for (let i = 0; i < 5; i++) {
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
			timeout: 10_000,
		});
		await dismissOnLandingDialogs(page);
		await page.getByTestId("end-turn-button").click();
	}

	// T7 — P1 lands on Phobos again → upgrade dialog.
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});

	await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
	await expect(page.getByTestId("upgrade-outpost-button")).toBeEnabled();
	await expect(page.getByTestId("upgrade-outpost-button")).toContainText("55");
	await page.getByTestId("upgrade-outpost-button").click();
	await expect(page.getByTestId("upgrade-dialog")).not.toBeVisible();

	await expect(page.getByTestId("tile-6")).toHaveAttribute("data-owner", "0");
	await expect(page.locator("[data-testid='tile-6'] .tile-outpost-pip")).toHaveCount(1);
	// T7 roll wraps Earth (+200): 840 + 200 - 55 outpost = 985
	await expect(page.getByTestId("hud-credits")).toContainText("985");
	await expect(page.getByTestId("hud-log")).toContainText("Outpost");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("unaffordable rent opens the liquidation dialog; bankruptcy ends the match with a victory modal", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// Seed 25 + credits 120/10: P1 buys Vesta (115) → 5 CR; P2 lands on it with
	// only 10 CR and owes 13 CR → unaffordable → forced choice.
	await startGame(page, 25, 2, [120, 10]);

	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("buy-confirm-button").click();
	await expect(page.getByTestId("hud-credits")).toContainText("5");
	await page.getByTestId("end-turn-button").click();

	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});

	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await expect(page.getByTestId("liquidation-pay-button")).toBeDisabled();
	await expect(page.getByTestId("liquidation-bankrupt-button")).toBeEnabled();
	// No properties to liquidate (P2 owns nothing) — only bankruptcy remains.
	await expect(page.getByTestId("liquidation-property-list")).toContainText("no properties");

	await page.getByTestId("liquidation-bankrupt-button").click();

	// Bankruptcy dissolves turn order; P1 is the sole survivor → victory.
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("victory-winner-name")).toHaveText("Player 1");
	await expect(page.getByTestId("victory-credits")).toContainText("15");
	await expect(page.getByTestId("end-turn-button")).toBeDisabled();
	await expect(page.getByTestId("hud-credits")).toContainText("15");

	// "View board" dismisses the modal and leaves the board visible.
	await page.getByTestId("victory-view-board-button").click();
	await expect(page.getByTestId("victory-dialog")).not.toBeVisible();
	await expect(page.getByTestId("board")).toBeVisible();

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("unaffordable rent: the player mortgages a property, then pays the rent", async ({ page }) => {
	const errors = collectErrors(page);

	// Seed 329 with credits 1200/150:
	// T1 P1 → 9 Vesta (buy 115 → 1085) · T2 P2 → 5 Mars (buy 150 → 0)
	// T3 P1 → 18 (Cosmic Anomaly card) · T4 P2 → 9 Vesta → rent 13 vs 0 CR
	await startGame(page, 329, 2, [1200, 150]);

	// T1
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await page.getByTestId("buy-confirm-button").click();
	await expect(page.getByTestId("hud-credits")).toContainText("1085");
	await page.getByTestId("end-turn-button").click();

	// T2
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await page.getByTestId("buy-confirm-button").click();
	await expect(page.getByTestId("hud-credits")).toContainText("0");
	await page.getByTestId("end-turn-button").click();

	// T3 — P1 → 18 (Cosmic Anomaly) — card dialog presents, then settles
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await expect(page.getByTestId("card-dialog")).toBeVisible();
	await page.getByTestId("card-continue-button").click();
	await expect(page.getByTestId("card-dialog")).not.toBeVisible();
	await expect(page.getByTestId("buy-dialog")).not.toBeVisible();
	await expect(page.getByTestId("upgrade-dialog")).not.toBeVisible();
	await expect(page.getByTestId("liquidation-dialog")).not.toBeVisible();
	await page.getByTestId("end-turn-button").click();

	// T4 — P2 lands on Vesta (owned by P1) → rent 13 vs 0 CR → liquidation
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});

	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	// P2 owns Mars (5) — the list shows it with its mortgage value (75)
	await expect(page.getByTestId("liquidation-row-5")).toBeVisible();
	await expect(page.getByTestId("liquidation-row-5")).toContainText("Mars");
	await expect(page.getByTestId("liquidation-pay-button")).toBeDisabled();

	// Mortgage Mars (+75 CR) — the rent becomes payable
	await page.getByTestId("liquidation-mortgage-5").click();
	await expect(page.getByTestId("hud-credits")).toContainText("75");
	await expect(page.getByTestId("liquidation-pay-button")).toBeEnabled();

	await page.getByTestId("liquidation-pay-button").click();
	await expect(page.getByTestId("liquidation-dialog")).not.toBeVisible();

	// P2: 75 - 13 = 62 · P1: 1085 + 13 = 1098
	await expect(page.getByTestId("hud-credits")).toContainText("62");
	await expect(page.getByTestId("hud-log")).toContainText("Vesta");
	await expect(page.getByTestId("hud-log")).toContainText("13 CR");
	await expect(page.getByTestId("tile-5")).not.toHaveAttribute("data-owner", "1");
	await expect(page.getByTestId("tile-9")).toHaveAttribute("data-owner", "0");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});
