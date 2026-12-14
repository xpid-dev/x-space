import { expect, test } from "@playwright/test";
import {
	expectCredits,
	expectDialog,
	expectNoDialog,
	expectTurnOf,
	forceCard,
	openSetup,
	placePlayer,
	roll,
	setBuildings,
	setCredits,
	setOwner,
	startGameSeam,
	trackErrors,
} from "./helpers";

/**
 * Milestone 2 — core economy E2E: purchase prompts, rent & Galaxy scaling,
 * on-landing upgrades, liquidation, bankruptcy hand-over, victory + rematch.
 * All board facts come from the pure engine; dice are forced via the seam.
 */
test.describe("core economy", () => {
	test("Buy prompt: claiming transfers credits, flags the tile, and logs the purchase", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await placePlayer(page, 0, 0);
		await roll(page, 1, 1); // Earth → Venus (unowned, 100 CR)

		await expectDialog(page, "buy");
		const dialog = page.locator('[data-dialog="buy"]');
		await expect(dialog).toContainText("Venus is unclaimed");
		await expect(dialog).toContainText("100 CR");

		await page.locator('[data-action="buy"]').click();
		await expectNoDialog(page, "buy");

		await expect(page.locator('[data-space="2"]')).toHaveAttribute("data-owner", "0");
		await expectCredits(page, 0, "1,400");
		await expect(page.locator("[data-hud]")).toContainText("claims Venus");
		expect(errors).toEqual([]);
	});

	test("Buy prompt: passing leaves credits and ownership untouched", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await placePlayer(page, 0, 0);
		await roll(page, 1, 1);
		await expectDialog(page, "buy");

		await page.locator('[data-action="pass"]').click();
		await expectNoDialog(page, "buy");

		await expect(page.locator('[data-space="2"]')).not.toHaveAttribute("data-owner");
		await expectCredits(page, 0, "1,500");
		await expect(page.locator("[data-hud]")).toContainText("passes on Venus");
		expect(errors).toEqual([]);
	});

	test("Buy prompt is forced: Escape and overlay clicks cannot dismiss it", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await placePlayer(page, 0, 0);
		await roll(page, 1, 1);
		await expectDialog(page, "buy");

		await page.keyboard.press("Escape");
		await expectDialog(page, "buy");

		await page.mouse.click(8, 8); // overlay, well outside the panel
		await expectDialog(page, "buy");

		// The decision still works afterwards.
		await page.locator('[data-action="buy"]').click();
		await expectNoDialog(page, "buy");
		expect(errors).toEqual([]);
	});

	test("Rent: System Bonus doubles rent across a full color pair", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		// Vega owns both Jovian planets (Jupiter + Europa): Europa base 20 → 40.
		await setOwner(page, 12, 1);
		await setOwner(page, 13, 1);
		await placePlayer(page, 0, 11);
		await roll(page, 1, 1); // → Europa

		await expectCredits(page, 0, "1,460");
		await expectCredits(page, 1, "1,540");
		await expect(page.locator("[data-hud]")).toContainText("paid 40 CR to Vega");
		await expect(page.locator("[data-hud]")).toContainText("System Bonus 2×");
		expect(errors).toEqual([]);
	});

	test("Galaxy toll: one Warp Gate charges 25 CR", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await setOwner(page, 3, 1); // Vega holds Andromeda only
		await placePlayer(page, 0, 1); // Mercury → roll 1+1 → Andromeda
		await roll(page, 1, 1);

		await expectCredits(page, 0, "1,475");
		await expectCredits(page, 1, "1,525");
		await expect(page.locator("[data-hud]")).toContainText("paid 25 CR to Vega");
		expect(errors).toEqual([]);
	});

	test("Galaxy toll: two Warp Gates scale the toll to 50 CR", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await setOwner(page, 3, 1);
		await setOwner(page, 10, 1); // + Whirlpool → toll 50
		await placePlayer(page, 0, 1);
		await roll(page, 1, 1);

		await expectCredits(page, 0, "1,450");
		await expectCredits(page, 1, "1,550");
		await expect(page.locator("[data-hud]")).toContainText("paid 50 CR to Vega");
		expect(errors).toEqual([]);
	});

	test("Upgrade bay: Outposts stack on an owned planet and gate the Starbase", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await setOwner(page, 2, 0); // Nova owns Venus (no Inner Rock pair yet)
		await placePlayer(page, 0, 0);
		await roll(page, 1, 1); // Earth → Venus

		await expectDialog(page, "upgrade");
		const tile = page.locator('[data-space="2"]');

		await page.locator('[data-action="build-outpost"]').click();
		await page.locator('[data-action="build-outpost"]').click();
		await expect(tile).toHaveAttribute("data-buildings", "2");
		await expectCredits(page, 0, "1,300");
		// Starbase is not on offer until three Outposts stand.
		await expect(page.locator('[data-action="build-starbase"]')).toHaveCount(0);

		await page.locator('[data-action="build-outpost"]').click();
		await expect(tile).toHaveAttribute("data-buildings", "3");
		await expectCredits(page, 0, "1,200");

		// Third Outpost up, but the Starbase stays locked without the pair.
		const starbase = page.locator('[data-action="build-starbase"]');
		await expect(starbase).toBeVisible();
		await expect(starbase).toBeDisabled();

		await page.locator('[data-action="upgrade-done"]').click();
		await expectNoDialog(page, "upgrade");
		await expect(page.locator("[data-hud]")).toContainText("raises Outpost 3 on Venus");
		expect(errors).toEqual([]);
	});

	test("Starbase: the tier-4 build unlocks with the full color pair", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await setOwner(page, 1, 0); // Mercury
		await setOwner(page, 2, 0); // + Venus → Inner Rock pair
		await setBuildings(page, 2, 3); // three Outposts already standing on Venus
		await placePlayer(page, 0, 0);
		await roll(page, 1, 1);

		await expectDialog(page, "upgrade");
		const starbase = page.locator('[data-action="build-starbase"]');
		await expect(starbase).toBeEnabled();
		await starbase.click();

		const tile = page.locator('[data-space="2"]');
		await expect(tile).toHaveAttribute("data-buildings", "4");
		await expect(tile.locator(".tile__star")).toHaveCount(1);
		// The seam pre-set the Outposts for free — only the 500 CR Starbase is charged.
		await expectCredits(page, 0, "1,000");
		await expect(page.locator("[data-hud]")).toContainText("constructs a Starbase");
		expect(errors).toEqual([]);
	});

	test("Liquidation: sell Outposts, mortgage holdings, then pay the debt", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		// Vega holds Europa with two Outposts: rent 280 CR.
		await setOwner(page, 13, 1);
		await setBuildings(page, 13, 2);
		// Nova owns Mars + Phobos with two Outposts on Mars, but only 100 CR.
		await setOwner(page, 5, 0);
		await setOwner(page, 6, 0);
		await setBuildings(page, 5, 2);
		await setCredits(page, 0, 100);
		await placePlayer(page, 0, 11); // Subspace Transmission → roll 1+1 → Europa
		await roll(page, 1, 1);

		await expectDialog(page, "liquidate");
		await expect(page.locator('[data-dialog="liquidate"]')).toContainText("Owes 280 CR to Vega");

		// Sell both Outposts on Mars: +50 each → 200 CR.
		const mars = page.locator('[data-space="5"]');
		await mars.locator('[data-action="sell-outpost"]').click();
		await mars.locator('[data-action="sell-outpost"]').click();
		await expectCredits(page, 0, "200");

		// Mortgage Mars (+70) → 270, still short; mortgage Phobos (+80) → 350,
		// which covers the 280 debt and auto-settles it (dialog closes itself).
		await mars.locator('[data-action="mortgage"]').click();
		await expectCredits(page, 0, "270");
		await page.locator('[data-space="6"] [data-action="mortgage"]').click();
		await expectNoDialog(page, "liquidate");

		await expectCredits(page, 0, "70"); // 350 − 280 (auto-settled)
		await expectCredits(page, 1, "1,780"); // 1500 + 280
		await expect(mars).toHaveAttribute("data-mortgaged", "true");
		await expect(page.locator("[data-hud]")).toContainText("settles 280 CR with Vega");
		expect(errors).toEqual([]);
	});

	test("Bankruptcy: holdings and last credits go to the creditor, then Victory", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		// Nova holds Europa at Starbase tier (925 CR rent); Vega is broke.
		await setOwner(page, 13, 0);
		await setBuildings(page, 13, 4);
		await setCredits(page, 1, 0);

		// Nova takes a harmless turn (pass on Venus), then Vega lands on Europa.
		await roll(page, 1, 1);
		await expectDialog(page, "buy");
		await page.locator('[data-action="pass"]').click();
		await page.locator('[data-action="end-turn"]').click();

		await placePlayer(page, 1, 11);
		await roll(page, 1, 1); // → Europa, 925 CR due, 0 CR in hand
		await expectDialog(page, "liquidate");
		await expect(page.locator('[data-dialog="liquidate"]')).toContainText("Owes 925 CR to Nova");
		await expect(page.locator('[data-dialog="liquidate"]')).toContainText("No holdings left");

		// Two-step bankruptcy confirmation.
		await page.locator('[data-action="bankrupt"]').click();
		await expect(page.locator('[data-action="bankrupt-confirm"]')).toBeVisible();
		await page.locator('[data-action="bankrupt-confirm"]').click();

		// Vega is eliminated; Nova is the last ship flying → Victory.
		await expectDialog(page, "victory");
		await expect(page.locator('[data-dialog="victory"]')).toContainText(
			"Nova rules the solar system",
		);
		await expect(page.locator('[data-panel="1"]')).toContainText("Eliminated");
		await expect(page.locator('[data-space="13"]')).toHaveAttribute("data-owner", "0");
		await expectCredits(page, 1, "—");

		// Rematch: same crew, fresh board.
		await page.locator('[data-action="victory-rematch"]').click();
		await expectNoDialog(page, "victory");
		await expect(page.locator('[data-space="13"]')).not.toHaveAttribute("data-owner");
		await expectCredits(page, 0, "1,500");
		await expectTurnOf(page, "Nova");
		expect(errors).toEqual([]);
	});

	test("Turn order: an eliminated ship is skipped", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 3);

		await setOwner(page, 13, 0);
		await setBuildings(page, 13, 4);
		await setCredits(page, 1, 0);

		// Turn 1 (Nova): harmless pass.
		await roll(page, 1, 1);
		await page.locator('[data-action="pass"]').click();
		await page.locator('[data-action="end-turn"]').click();

		// Turn 2 (Vega): lands on Europa's Starbase and goes bankrupt.
		await placePlayer(page, 1, 11);
		await roll(page, 1, 1);
		await expectDialog(page, "liquidate");
		await page.locator('[data-action="bankrupt"]').click();
		await page.locator('[data-action="bankrupt-confirm"]').click();
		await expectNoDialog(page, "liquidate");
		await expect(page.locator('[data-panel="1"]')).toContainText("Eliminated");
		await page.locator('[data-action="end-turn"]').click();

		// Turn 3 (Rigel): harmless pass, then back around…
		await expectTurnOf(page, "Rigel");
		await roll(page, 1, 1);
		await page.locator('[data-action="pass"]').click();
		await page.locator('[data-action="end-turn"]').click();

		// Turn 4 (Nova): ending the turn must skip the eliminated Vega…
		await expectTurnOf(page, "Nova");
		// Milestone 3: card spaces draw — force a harmless card (Solar Sail
		// Bonus: +100 CR, no move) so the skip logic stays the only variable.
		await forceCard(page, "cosmic-anomaly", 6);
		await roll(page, 1, 1); // Venus → Cosmic Anomaly (card space)
		await expectDialog(page, "card");
		await page.locator('[data-action="resolve-card"]').click();
		await page.locator('[data-action="end-turn"]').click();

		// …and hand the controls to Rigel, not Vega.
		await expectTurnOf(page, "Rigel");
		expect(errors).toEqual([]);
	});
});

test.describe("core economy (reduced motion)", () => {
	test.use({ reducedMotion: "reduce" });

	test("action dialogs appear instantly with no WAAPI animation", async ({ page }) => {
		const errors = trackErrors(page);
		await openSetup(page);
		await startGameSeam(page, 2);

		await placePlayer(page, 0, 0);
		await roll(page, 1, 1);
		await expectDialog(page, "buy");

		// Reduced motion: enter/exit are no-ops, so nothing is animating.
		const animations = await page.evaluate(() => {
			const el = document.querySelector('[data-dialog="buy"]');
			return el?.getAnimations().length ?? -1;
		});
		expect(animations).toBe(0);

		await page.locator('[data-action="buy"]').click();
		await expectNoDialog(page, "buy");
		expect(errors).toEqual([]);
	});
});
