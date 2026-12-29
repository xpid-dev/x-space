import { expect, test } from "@playwright/test";
import {
	boot,
	cardDialog,
	creditsOf,
	dialog,
	queueDice,
	roll,
	rollSettled,
	seamState,
	setCredits,
	setNextCardDraws,
	setPosition,
	startMatch,
	takeTurn,
	token,
	trackErrors,
} from "./helpers";

/**
 * Milestone 3 card E2E: the reveal dialog gates the turn, forced draws prove
 * deck plumbing (discard piles, hand), Escape Thrusters free the Black Hole,
 * card fees create real debt, and the hotseat handoff banner announces the
 * next pilot without blocking the UI. Card-space semantics themselves are
 * covered by the pure engine suite (cards.test.ts / modifiers.test.ts).
 *
 * Board facts: card spaces 4 (anomaly) · 11 (transmission) · 18 (anomaly) ·
 * 25 (transmission). Anomaly deck holds 14 cards.
 */

test.describe("cards", () => {
	test("a card-space landing reveals the drawn card and gates the turn", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 15);
		await queueDice(page, [[1, 2]]); // P1: 15 → 18 (Cosmic Anomaly)
		await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]); // grant 50

		await rollSettled(page);
		const card = cardDialog(page);
		await expect(card).toBeVisible();
		await expect(card).toContainText("Cosmic Anomaly");
		await expect(card).toContainText("Stellar Nursery");
		await expect(card.getByTestId("card-effect-summary")).toContainText("50");
		// The reveal gates End Turn until dismissed.
		await expect(page.getByRole("button", { name: "End Turn" })).toBeHidden();

		await card.getByRole("button", { name: "Continue" }).click();
		await expect(card).toHaveCount(0);
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		expect(await creditsOf(page, "p1")).toBe(1550);
		await expect(token(page, "p1")).toHaveAttribute("data-space", "18");

		// The card landed in the anomaly discard pile.
		const state = await seamState(page);
		expect(state?.decks.anomaly.discard).toContain("anomaly-stellar-nursery");
		expect(state?.decks.anomaly.draw).toHaveLength(13);
		expect(errors).toEqual([]);
	});

	test("consecutive draws never repeat: both cards pile into the discard", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 15);
		await setPosition(page, "p2", 2);
		await queueDice(page, [
			[1, 2], // P1: 15 → 18 (anomaly)
			[1, 1], // P2: 2 → 4 (anomaly)
		]);
		await setNextCardDraws(page, "anomaly", [
			"anomaly-stellar-nursery", // +50
			"anomaly-supernova", // +120
		]);

		await roll(page); // P1: reveal → continue → End Turn
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		await page.getByRole("button", { name: "End Turn" }).click();

		await roll(page); // P2: reveal → continue
		await expect(cardDialog(page)).toHaveCount(0);
		expect(await creditsOf(page, "p1")).toBe(1550);
		expect(await creditsOf(page, "p2")).toBe(1620);

		const state = await seamState(page);
		expect(state?.decks.anomaly.discard).toEqual(
			expect.arrayContaining(["anomaly-stellar-nursery", "anomaly-supernova"]),
		);
		expect(state?.decks.anomaly.draw).toHaveLength(12); // 14 − 2 drawn
		expect(errors).toEqual([]);
	});

	test("Escape Thrusters ride to the hand and free the Black Hole for free", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 20);
		await queueDice(page, [
			[2, 3], // P1: 20 → 25 (Subspace Transmission)
			[1, 1], // P2: 0 → 2 (Venus, unowned → pass prompt)
		]);
		await setNextCardDraws(page, "transmission", ["transmission-escape-thrusters"]);

		await roll(page); // P1 draws the thruster
		await expect(page.getByTestId("hud-thrusters")).toBeVisible();
		await page.getByRole("button", { name: "End Turn" }).click();

		await takeTurn(page); // P2's safe turn

		// Trap P1, then burn the held thruster instead of fuel or dice.
		await setPosition(page, "p1", 11);
		await queueDice(page, [[1, 2]]); // 11 → 14: TRAPPED (non-doubles landing)
		await roll(page);
		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "true");
		const thrusters = page.getByTestId("use-thrusters");
		await expect(thrusters).toBeVisible();
		await thrusters.click();

		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "false");
		expect(await creditsOf(page, "p1")).toBe(1500); // free escape
		const state = await seamState(page);
		expect(state?.players.find((p) => p.id === "p1")?.heldCards).toEqual([]);
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("an unpayable card fee becomes debt and can bankrupt the drawer", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setCredits(page, "p1", 30);
		await setPosition(page, "p1", 15);
		await queueDice(page, [[1, 2]]); // 15 → 18 (anomaly)
		await setNextCardDraws(page, "anomaly", ["anomaly-antimatter-cascade"]); // pay 200

		await rollSettled(page);
		await cardDialog(page).getByRole("button", { name: "Continue" }).click();

		// The fee created debt: the liquidation dialog takes over the turn.
		await expect(dialog(page)).toBeVisible();
		await expect(page.getByText("No assets left to liquidate.")).toBeVisible();
		await page.getByRole("button", { name: "Declare Bankruptcy" }).click();

		const victory = page.getByRole("dialog", { name: "Victory" });
		await expect(victory).toBeVisible();
		const state = await seamState(page);
		expect(state?.winnerId).toBe("p2");
		expect(state?.endReason).toBe("elimination");
		expect(errors).toEqual([]);
	});

	test("the handoff banner announces the next pilot without blocking the UI", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await setPosition(page, "p1", 0);
		await queueDice(page, [[1, 1]]); // → Venus, unowned → pass

		await roll(page);
		await page.getByRole("button", { name: "End Turn" }).click();

		const handoff = page.getByTestId("turn-handoff");
		await expect(handoff).toBeVisible();
		await expect(handoff).toContainText("Orion");
		// The banner is decorative: the next roll works while it is still up.
		await queueDice(page, [[1, 1]]); // P2: 0 → 2 (Venus, unowned → pass)
		await roll(page);
		// …and it dismisses itself on a timer.
		await expect(handoff).toBeHidden({ timeout: 4_000 });
		expect(errors).toEqual([]);
	});
});
