/**
 * Milestone 2 E2E — the full economy loop: Buy/Pass, rent, on-landing upgrades,
 * liquidation/bankruptcy, victory and activity log rendering.
 *
 * All specs go through the ?test=1 seam (deterministic dice) and never sleep.
 */
import { expect, type Page, test } from "@playwright/test";
import {
	launchNewMatch,
	rollAndSettle,
	seamState,
	setCredits,
	setDice,
	setPosition,
} from "./seam-helper";

function watchErrors(page: Page) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test.describe("economy (milestone 2)", () => {
	test("buy flow prompts for an unowned property, buys it and shows ownership on the tile", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		await setPosition(page, 0, 0); // start at Earth
		await setDice(page, 1, 1); // total 2 → land on 2 (Venus, price 80)
		const rolled = await rollAndSettle(page);

		expect(rolled.pendingPurchase).toEqual({ spaceId: 2, price: 80 });

		await expect(page.getByRole("dialog")).toBeVisible();
		await page.getByRole("button", { name: /Buy for 80 Cr/ }).click();

		await expect(page.getByRole("dialog")).toBeHidden();
		const settled = await seamState(page);
		expect(settled.pendingPurchase).toBeNull();
		expect(settled.properties[2].ownerId).toBe(0);
		expect(settled.players[0].credits).toBe(1500 - 80);
		expect(settled.log.some((e) => e.kind === "buy")).toBe(true);

		// The tile reflects ownership.
		await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "0");
		await expect(page.getByTestId("owner-chip-2")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("pass flow leaves the space unowned", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		await setPosition(page, 0, 0);
		await setDice(page, 1, 1);
		await rollAndSettle(page);

		await expect(page.getByRole("dialog")).toBeVisible();
		await page.getByRole("button", { name: "Pass" }).click();
		await expect(page.getByRole("dialog")).toBeHidden();

		const settled = await seamState(page);
		expect(settled.pendingPurchase).toBeNull();
		expect(settled.properties[2].ownerId).toBeNull();
		expect(
			settled.log.some((e) => e.kind === "turn" || e.kind === "move" || e.kind === "pass"),
		).toBe(true);
		expect(errors).toEqual([]);
	});

	test("a Galaxy prompt offers the flat galaxy price and can be bought", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		await setPosition(page, 0, 1); // Andromeda at 3
		await setDice(page, 1, 1); // total 2 → land on 3 (Andromeda galaxy)
		const rolled = await rollAndSettle(page);

		expect(rolled.pendingPurchase).toEqual({ spaceId: 3, price: 200 });

		await page.getByRole("button", { name: /Buy for 200 Cr/ }).click();
		await expect(page.getByRole("dialog")).toBeHidden();

		const settled = await seamState(page);
		expect(settled.properties[3].ownerId).toBe(0);
		expect(settled.players[0].credits).toBe(1500 - 200);
		expect(errors).toEqual([]);
	});

	test("on-landing upgrades: build an Outpost, then continue", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		// Own Venus (land + buy).
		await setPosition(page, 0, 0);
		await setDice(page, 1, 1);
		await rollAndSettle(page);
		await page.getByRole("button", { name: /Buy for 80 Cr/ }).click();
		await expect(page.getByRole("dialog")).toBeHidden();

		// Re-land on Venus and build an Outpost.
		await setPosition(page, 0, 0);
		await setDice(page, 1, 1);
		const rolled = await rollAndSettle(page);
		expect(rolled.pendingUpgrade).toEqual({ spaceId: 2 });

		await expect(page.getByRole("dialog")).toBeVisible();
		await page.getByRole("button", { name: /Build Outpost 1/ }).click();

		const after = await seamState(page);
		expect(after.properties[2].outposts).toBe(1);
		expect(after.players[0].credits).toBe(1500 - 80 - 30); // outpost = 40% of 80 → 30

		// Outpost icons on the tile.
		await expect(page.getByTestId("upgrades-2")).toBeVisible();

		// Continue past the prompt.
		await page.getByRole("button", { name: "Continue" }).click();
		await expect(page.getByRole("dialog")).toBeHidden();
		expect((await seamState(page)).pendingUpgrade).toBeNull();

		expect(errors).toEqual([]);
	});

	test("unaffordable rent opens the liquidation dialog; bankruptcy triggers victory", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		// Player 0 buys Venus (turn 1).
		await setPosition(page, 0, 0);
		await setDice(page, 1, 1);
		await rollAndSettle(page);
		await page.getByRole("button", { name: /Buy for 80 Cr/ }).click();
		await expect(page.getByRole("dialog")).toBeHidden();

		// End player 0's turn, then force player 1 broke at the start of its turn.
		await page.evaluate(() => window.__SPACE_MONOPOLY__?.endTurn());
		await setPosition(page, 1, 0);
		await setCredits(page, 1, 5);

		// Player 1 lands on Venus (owned by player 0) and is short of rent.
		await setDice(page, 1, 1);
		const rolled = await rollAndSettle(page);
		expect(rolled.players[1].position).toBe(2);
		expect(rolled.pendingLiquidation).toBeTruthy();
		expect(rolled.pendingLiquidation?.creditorId).toBe(0);

		await expect(page.getByRole("dialog")).toBeVisible();

		// No assets to sell — declare bankruptcy and let the match end.
		await page.getByRole("button", { name: /Declare Bankruptcy/ }).click();

		// Victory dialog: player 0 is the last surviving ship.
		await expect(page.getByText(/wins!/)).toBeVisible();
		const settled = await seamState(page);
		expect(settled.victory).toEqual({ winnerId: 0, reason: "last-standing" });
		expect(settled.players[1].bankrupt).toBe(true);
		expect(settled.players[0].credits).toBe(1500 - 80 + 5);

		expect(errors).toEqual([]);
	});

	test("mortgage settles rent — the space is released and the dialog closes", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		// Player 0 buys Venus on turn 1 (turn 1, position 0).
		await setPosition(page, 0, 0);
		await setDice(page, 1, 1);
		await rollAndSettle(page);
		await page.getByRole("button", { name: /Buy for 80 Cr/ }).click();
		await expect(page.getByRole("dialog")).toBeHidden();

		// End player 0's turn → player 1's turn.
		await page.evaluate(() => window.__SPACE_MONOPOLY__?.endTurn());

		// Player 1 buys Ceres (8) on its own turn.
		await setPosition(page, 1, 6);
		await setDice(page, 1, 1);
		await rollAndSettle(page);
		await page.getByRole("button", { name: /Buy for 140 Cr/ }).click();
		await expect(page.getByRole("dialog")).toBeHidden();

		// Player 1 becomes broke and lands on Venus (owned by player 0).
		await setCredits(page, 1, 5);
		await setPosition(page, 1, 0);
		await setDice(page, 1, 1);
		const rolled = await rollAndSettle(page);
		expect(rolled.pendingLiquidation).toBeTruthy();
		expect(rolled.players[1].position).toBe(2);

		// Mortgage Ceres (+70) — rent (26) auto-pays.
		await page.getByRole("button", { name: /Mortgage/ }).click();
		await expect(page.getByRole("dialog")).toBeHidden();

		const settled = await seamState(page);
		expect(settled.properties[8].ownerId).toBeNull(); // Ceres released
		expect(settled.pendingLiquidation).toBeNull();
		expect(settled.players[1].credits).toBe(5 + 70 - 26);
		expect(settled.players[0].credits).toBe(1500 - 80 + 26);

		expect(errors).toEqual([]);
	});

	test("activity log is rendered and lists rolling plus buying", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		await setPosition(page, 0, 0);
		await setDice(page, 1, 1);
		await rollAndSettle(page);
		await page.getByRole("button", { name: /Buy for 80 Cr/ }).click();

		await expect(page.getByText("Mission Log")).toBeVisible();

		const settled = await seamState(page);
		expect(settled.log.some((e) => e.kind === "roll")).toBe(true);
		expect(settled.log.some((e) => e.kind === "buy")).toBe(true);

		expect(errors).toEqual([]);
	});
});
