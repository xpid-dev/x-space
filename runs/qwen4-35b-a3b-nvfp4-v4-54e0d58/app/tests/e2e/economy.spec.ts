import { expect, test } from "@playwright/test";
import {
	auctionDialog,
	boot,
	creditsOf,
	dialog,
	queueDice,
	roll,
	rollSettled,
	seamState,
	setCredits,
	setOwnership,
	setPosition,
	startMatch,
	token,
	trackErrors,
} from "./helpers";

/**
 * Milestone 2 economy E2E: buy/pass prompts, rent with the color-pair System
 * Bonus, structure tiers, galaxy scaling, debt → liquidation → bankruptcy,
 * turn-order skipping and victory detection. Runs at desktop AND mobile.
 *
 * Board facts used here: Venus(2) 100 cr, base rent 10, inner-rock pair with
 * Mercury(1); Jupiter(12) 240 cr (base rent 24); Pluto(22) 440 cr (mortgage
 * 220); Mars(5) 140 cr (outpost sells for 50); Triangulum(24) galaxy;
 * galaxies sit at 3/10/17/24. Start credits: 1500. Dice are 1-based pairs;
 * a two-dice roll can never total 1, so single-step landings use position
 * seeds instead (e.g. seed 10 + [1,1] lands on 12).
 */

test.describe("economy", () => {
	test("buying claims the space: credits transfer, tile marked, End Turn ungated", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 500);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]); // P1: 0 → 2 (Venus, 100 cr)

		await rollSettled(page);
		await expect(dialog(page)).toBeVisible();
		// End Turn stays gated while the prompt is open.
		await expect(page.getByRole("button", { name: "End Turn" })).toBeHidden();
		await page.getByRole("button", { name: "Buy · 100 cr" }).click();
		await expect(dialog(page)).toHaveCount(0);
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		expect(await creditsOf(page, "p1")).toBe(400);
		await expect(page.locator('.tile[data-space="2"]')).toHaveAttribute("data-owner", "p1");
		await expect(page.getByTestId("hud-log")).toContainText("Nova bought Venus for 100 cr");
		await page.getByRole("button", { name: "End Turn" }).click();
		expect(errors).toEqual([]);
	});

	test("passing opens an Orbital Auction; an all-drop rotation leaves the space unowned", async ({
		page,
	}) => {
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 30); // below Venus' 100 cr price
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]);

		await rollSettled(page);
		await expect(page.getByRole("button", { name: "Can't afford" })).toBeDisabled();
		await page.getByRole("button", { name: "Pass" }).click();
		// M7: the pass no longer leaves it unowned — it opens an auction.
		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();
		expect((await seamState(page))?.auction).toMatchObject({ spaceIndex: 2 });
		// p2 (human, cursor) drops; the passer never bid → the auction fails.
		await auc.getByTestId("auction-drop").click();
		await expect(auc).toHaveCount(0);
		expect(await creditsOf(page, "p1")).toBe(30);
		await expect(page.locator('.tile[data-space="2"]')).not.toHaveAttribute("data-owner");
		await expect(page.getByTestId("hud-log")).toContainText("Nova passed on Venus");
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
	});

	test("rent pays the owner, doubled by the color-pair System Bonus", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setOwnership(page, "p2", [{ index: 1 }, { index: 2 }]); // inner-rock pair
		await setCredits(page, "p1", 300);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]); // → Venus (P2's): base 10 ×2 pair = 20

		await rollSettled(page);
		await expect(dialog(page)).toHaveCount(0); // owned landing: no prompt
		expect(await creditsOf(page, "p1")).toBe(280);
		expect(await creditsOf(page, "p2")).toBe(1520);
		await expect(page.getByTestId("hud-log")).toContainText("Nova paid 20 cr rent to Orion");
		await page.getByRole("button", { name: "End Turn" }).click();
		expect(errors).toEqual([]);
	});

	test("outposts stack on a landed-owned world and the dialog stays open", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await setOwnership(page, "p1", [{ index: 2 }]); // Venus, no structures
		await setCredits(page, "p1", 1000);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]);

		await rollSettled(page);
		await expect(dialog(page)).toBeVisible();
		const build = page.getByRole("button", { name: /Build Outpost · 100 cr/ });
		await build.click();
		expect(await creditsOf(page, "p1")).toBe(900);
		await expect(page.locator('.tile[data-space="2"]')).toHaveAttribute("aria-label", /1 outpost/);
		await build.click(); // prompt persists across builds
		expect(await creditsOf(page, "p1")).toBe(800);
		await expect(page.locator('.tile[data-space="2"]')).toHaveAttribute("aria-label", /2 outposts/);
		// Without the color pair, the Starbase option never appears.
		await expect(page.getByRole("button", { name: /Build Starbase/ })).toHaveCount(0);
		await page.getByRole("button", { name: "Done" }).click();
		await expect(dialog(page)).toHaveCount(0);
		await page.getByRole("button", { name: "End Turn" }).click();
	});

	test("Starbase unlocks with the color pair and three outposts", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		// Pair incomplete: at 3 outposts nothing is buildable → no prompt at all.
		await setOwnership(page, "p1", [{ index: 2, outposts: 3 }]);
		await setCredits(page, "p1", 1000);
		await setPosition(page, "p1", 0);
		await queueDice(page, [
			[1, 1],
			[1, 1],
		]);
		await rollSettled(page);
		await expect(dialog(page)).toHaveCount(0);
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		await page.getByRole("button", { name: "End Turn" }).click();

		// P2 lands on P1's Venus: pays 3-outpost rent (60), no prompt.
		await roll(page);
		expect(await creditsOf(page, "p1")).toBe(1080);
		await page.getByRole("button", { name: "End Turn" }).click();

		// Complete the pair, land again: the Starbase option appears and builds.
		await setOwnership(page, "p1", [{ index: 1 }, { index: 2, outposts: 3 }]);
		await setCredits(page, "p1", 1000);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]);
		await rollSettled(page);
		const starbase = page.getByRole("button", { name: /Build Starbase · 400 cr/ });
		await expect(starbase).toBeEnabled();
		await starbase.click();
		expect(await creditsOf(page, "p1")).toBe(600);
		await expect(page.locator('.tile[data-space="2"]')).toHaveAttribute("aria-label", /starbase/);
		await expect(page.getByTestId("hud-log")).toContainText("Nova built a Starbase on Venus");
		await page.getByRole("button", { name: "Done" }).click();
		await expect(dialog(page)).toHaveCount(0);
		await page.getByRole("button", { name: "End Turn" }).click();
	});

	test("rent tiers scale with structures: outpost ×3, starbase ×10", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		// Starbase tier: 10 ×10 = 100.
		await setOwnership(page, "p2", [{ index: 2, outposts: 3, starbase: true }]);
		await setCredits(page, "p1", 300);
		await setPosition(page, "p1", 0);
		await queueDice(page, [
			[1, 1],
			[1, 1],
			[1, 1],
		]);

		await rollSettled(page);
		expect(await creditsOf(page, "p1")).toBe(200);
		expect(await creditsOf(page, "p2")).toBe(1600);
		await page.getByRole("button", { name: "End Turn" }).click();

		await roll(page); // P2 lands on its own starbase world: no prompt
		await page.getByRole("button", { name: "End Turn" }).click();

		// Downgrade to one outpost: 10 ×3 = 30.
		await setOwnership(page, "p2", [{ index: 2, outposts: 1 }]);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]);
		await roll(page);
		expect(await creditsOf(page, "p1")).toBe(170);
		expect(await creditsOf(page, "p2")).toBe(1630);
	});

	test("galaxy rent scales with the owner's unencumbered galaxy count", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await setOwnership(page, "p2", [{ index: 3 }, { index: 10 }, { index: 24 }]);
		await setCredits(page, "p1", 300);
		await setPosition(page, "p1", 1);
		await queueDice(page, [[1, 1]]); // → Andromeda (3, P2's): owner holds 3 → 100

		await rollSettled(page);
		expect(await creditsOf(page, "p1")).toBe(200);
		expect(await creditsOf(page, "p2")).toBe(1600);
		await expect(page.getByTestId("hud-log")).toContainText(
			"Nova paid 100 cr rent to Orion (Andromeda)",
		);
		await page.getByRole("button", { name: "End Turn" }).click();
	});

	test("unpayable rent creates debt; mortgaging an asset auto-settles it", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 20);
		await setOwnership(page, "p1", [{ index: 22 }]); // Pluto: mortgage pays 220
		await setOwnership(page, "p2", [{ index: 12 }]); // Jupiter: base rent 24
		await setPosition(page, "p1", 10);
		await queueDice(page, [[1, 1]]); // 10 → 12 (Jupiter): 24 > 20 → debt

		await rollSettled(page);
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page)).toContainText("Orion");
		await expect(page.getByRole("button", { name: "End Turn" })).toBeHidden();
		await expect(page.getByTestId("hud-log")).toContainText("Nova can't afford 24 cr rent");

		await page.getByRole("button", { name: /Mortgage · \+220/ }).click();
		await expect(dialog(page)).toHaveCount(0); // auto-settled on sufficient credits
		expect(await creditsOf(page, "p1")).toBe(216); // 20 + 220 − 24
		expect(await creditsOf(page, "p2")).toBe(1524);
		const state = await seamState(page);
		expect(state?.pendingDebt).toBeNull();
		expect(state?.ownership["22"]?.mortgaged).toBe(true);
		await expect(page.locator('.tile[data-space="22"]')).toHaveClass(/tile--mortgaged/);
		await expect(page.getByTestId("hud-log")).toContainText("settled 24 cr of debt");
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		await page.getByRole("button", { name: "End Turn" }).click();
		expect(errors).toEqual([]);
	});

	test("selling an outpost settles the debt", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 5);
		await setOwnership(page, "p1", [{ index: 5, outposts: 1 }]); // Mars + outpost (sells +50)
		await setOwnership(page, "p2", [{ index: 12 }]);
		await setPosition(page, "p1", 10);
		await queueDice(page, [[1, 1]]); // → Jupiter: 24 > 5 → debt

		await rollSettled(page);
		await expect(page.getByRole("button", { name: /Sell Outpost · \+50/ })).toBeVisible();
		await page.getByRole("button", { name: /Sell Outpost · \+50/ }).click();
		expect(await creditsOf(page, "p1")).toBe(31); // 5 + 50 − 24
		expect(await creditsOf(page, "p2")).toBe(1524);
		const state = await seamState(page);
		expect(state?.pendingDebt).toBeNull();
		expect(state?.ownership["5"]?.outposts).toBe(0);
		await expect(page.getByTestId("hud-log")).toContainText("sold an Outpost on Mars");
		await page.getByRole("button", { name: "End Turn" }).click();
	});

	test("bankruptcy transfers the estate and ends a 2-player match", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 5); // no assets: nothing to liquidate
		await setOwnership(page, "p2", [{ index: 12 }]);
		await setPosition(page, "p1", 10);
		await queueDice(page, [[1, 1]]); // → Jupiter: debt 24 > 5

		await rollSettled(page);
		await expect(page.getByText("No assets left to liquidate.")).toBeVisible();
		await page.getByRole("button", { name: "Declare Bankruptcy" }).click();

		const victory = page.getByRole("dialog", { name: "Victory" });
		await expect(victory).toBeVisible();
		await expect(victory).toContainText("Orion");
		const state = await seamState(page);
		expect(state?.winnerId).toBe("p2");
		expect(state?.players.find((p) => p.id === "p1")?.bankrupt).toBe(true);
		expect(state?.players.find((p) => p.id === "p1")?.credits).toBe(0);
		expect(await creditsOf(page, "p2")).toBe(1505); // 1500 + estate
		await expect(page.getByTestId("hud-log")).toContainText("Orion wins the sector!");
		await expect(token(page, "p1")).toHaveAttribute("data-space", "12");

		await victory.getByRole("button", { name: "New Match" }).click();
		await expect(page.getByRole("button", { name: "Start Match" })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("bankruptcy skips the eliminated player in turn order", async ({ page }) => {
		await boot(page);
		await startMatch(page, 3);
		await setOwnership(page, "p3", [{ index: 12 }]); // Vega owns Jupiter

		await setPosition(page, "p1", 0);
		await queueDice(page, [
			[2, 3],
			[1, 1],
		]);
		await roll(page); // P1: 0 → 5 (Mars, unowned) → pass → auction drops out
		await page.getByRole("button", { name: "End Turn" }).click();

		// P2 lands on Vega's Jupiter with 3 cr → debt 24 → bankrupts out.
		await setCredits(page, "p2", 3);
		await setPosition(page, "p2", 10);
		await queueDice(page, [[1, 1]]);
		await rollSettled(page);
		await page.getByRole("button", { name: "Declare Bankruptcy" }).click();

		// The turn auto-ends and skips the eliminated player: Vega is up.
		await expect(page.locator(".hud-pilot-name")).toHaveText("Vega");
		await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();
		const state = await seamState(page);
		expect(state?.players.find((p) => p.id === "p2")?.bankrupt).toBe(true);
		expect(state?.winnerId).toBeNull(); // two players remain
		expect(await creditsOf(page, "p3")).toBe(1503); // 1500 + P2's 3 cr estate
	});

	test("out-of-range seam dice cannot crash the board (DEF-1)", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 500);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[0, 7]]); // invalid dice: the HUD must degrade, not blank

		await rollSettled(page);
		await expect(page.locator(".tile")).toHaveCount(28);
		await expect(page.locator(".die")).toHaveCount(2);
		expect(errors).toEqual([]);
		await page.getByRole("button", { name: "End Turn" }).click();
		await expect(page.locator(".hud-pilot-name")).toHaveText("Orion");
	});

	test("dialogs honor prefers-reduced-motion", async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 500);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]);

		await rollSettled(page);
		const panel = await page
			.locator("[data-testid='action-dialog']")
			.evaluate((el) => getComputedStyle(el).animationName);
		const overlay = await page
			.locator("[data-testid='dialog-overlay']")
			.evaluate((el) => getComputedStyle(el).animationName);
		expect(panel).toBe("none");
		expect(overlay).toBe("none");
		await page.getByRole("button", { name: "Pass" }).click();
		// M7: the pass opens the auction dialog — also animation-free.
		const auc = auctionDialog(page);
		await expect(auc).toBeVisible();
		const auctionPanel = await auc.evaluate((el) => getComputedStyle(el).animationName);
		expect(auctionPanel).toBe("none");
		await auc.getByTestId("auction-drop").click(); // p2 drops → p1 never bid → fails
		await expect(auc).toHaveCount(0);
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
	});
});
