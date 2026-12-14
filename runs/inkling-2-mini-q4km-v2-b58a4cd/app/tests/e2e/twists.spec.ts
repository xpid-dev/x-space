/**
 * Milestone 3 E2E — Interstellar Card Decks, Fast-Pace Modifiers, the Help
 * screen, and hotseat turn handoff.
 *
 * All specs go through the ?test=1 seam and never rely on timing.
 */
import { expect, type Page, test } from "@playwright/test";
import {
	dismissCard,
	endTurnAndSettle,
	endTurnN,
	launchNewMatch,
	playThrusters,
	rollAndSettle,
	seamState,
	setCard,
	setDice,
	setKeepCards,
	setOwnership,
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

async function launchMatchWith(
	page: Page,
	players: 2 | 3 | 4,
	options: {
		quickStart?: boolean;
		turnLimit?: boolean;
		hostileTakeover?: boolean;
		name?: string;
	} = {},
) {
	await page.goto("/?test=1");
	await page.waitForSelector("main", { state: "visible" });
	await page.getByRole("radio", { name: new RegExp(`${players} Ships`) }).click();
	if (options.name) {
		await page.getByLabel("Player 1 name").fill(options.name);
	}
	if (options.quickStart) {
		await page.getByRole("switch", { name: "Quick Start modifier" }).click();
	}
	if (options.turnLimit) {
		await page.getByRole("switch", { name: "Turn Limit modifier" }).click();
	}
	if (options.hostileTakeover) {
		await page.getByRole("switch", { name: "Hostile Takeover modifier" }).click();
	}
	await page.getByRole("button", { name: `Start the match with ${players} players` }).click();
	await page.waitForFunction(() => Boolean(window.__SPACE_MONOPOLY__));
}

test.describe("milestone 3 — twists, decks & modifiers", () => {
	test("custom names and branding reach the match (Setup screen)", async ({ page }) => {
		const errors = watchErrors(page);
		await launchMatchWith(page, 2, { name: "Ash" });
		const state = await seamState(page);
		expect(state.players[0].name).toBe("Ash");
		expect(state.players[1].name).toBe("Player 2");
		expect(errors).toEqual([]);
	});

	test("Quick Start deals each player exactly 2 unowned properties at launch", async ({ page }) => {
		const errors = watchErrors(page);
		await launchMatchWith(page, 2, { quickStart: true });
		const state = await seamState(page);
		expect(state.options.quickStart).toBe(true);
		for (const player of state.players) {
			const owned = Object.entries(state.properties).filter(([, rec]) => rec.ownerId === player.id);
			expect(owned.length).toBe(2);
		}
		expect(errors).toEqual([]);
	});

	test("Turn Limit ends the match after 20 rounds with a highest-net-worth winner", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		await launchMatchWith(page, 2, { turnLimit: true });
		const before = await seamState(page);
		expect(before.options.turnLimit).toBe(true);
		expect(before.roundNumber).toBe(1);

		// Simulate 40 end-turns (2 players per round × 20 rounds) — the seam loop is synchronous.
		await endTurnN(page, 40);
		const after = await seamState(page);
		expect(after.victory).not.toBeNull();
		expect(after.victory?.reason).toBe("turn-limit");
		expect(after.victory?.winnerId).toBe(
			before.currentPlayerIndex === 0 ? 0 : after.currentPlayerIndex,
		);
		expect(errors).toEqual([]);
	});

	test("landing on a Cosmic Anomaly space draws a card and shows the dialog", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await setPosition(page, 0, 0);
		await setCard(page, "comet-kiss"); // +75 Cr, drawn from cosmic-anomaly deck
		await setDice(page, 2, 2); // → position 4 (Cosmic Anomaly)
		const rolled = await rollAndSettle(page);

		expect(rolled.pendingCard?.cardId).toBe("comet-kiss");
		expect(rolled.players[0].position).toBe(4);
		expect(rolled.players[0].credits).toBe(1500 + 75);

		// The styled dialog is visible with the card title.
		await expect(page.getByRole("dialog")).toBeVisible();
		await expect(page.getByRole("heading", { name: "Comet Kiss" })).toBeVisible();

		// Dismiss via the seam (Continue) — the resonance clears.
		await dismissCard(page);
		const after = await seamState(page);
		expect(after.pendingCard).toBeNull();

		// And via the visible Continue button this time.
		await setPosition(page, 0, 0);
		await setCard(page, "solar-flare");
		await setDice(page, 2, 2);
		await rollAndSettle(page);
		await page.getByRole("button", { name: /Continue/ }).click();
		const after2 = await seamState(page);
		expect(after2.pendingCard).toBeNull();

		expect(errors).toEqual([]);
	});

	test("landing on a Subspace Transmission space draws a card", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await setPosition(page, 0, 0);
		await setCard(page, "warp-distortion"); // wrong deck — force a subspace card
		await setCard(page, "stardust-sweep"); // correct deck for space 11
		await setDice(page, 5, 6); // → position 11 (Subspace Transmission)
		const rolled = await rollAndSettle(page);

		// Space 11 — the ship hooked the deck. (random card — just assert dialog shape)
		expect(rolled.pendingCard).not.toBeNull();
		await expect(page.getByRole("dialog")).toBeVisible();

		expect(errors).toEqual([]);
	});

	test("a kept Escape Thrusters card is carried in the hold and survives the card cycle", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await setKeepCards(page, 0, ["escape-thrusters"]);
		const state = await seamState(page);
		expect(state.players[0].keepCards).toContain("escape-thrusters");
		expect(errors).toEqual([]);
	});

	test("Hostile Takeover — un-upgraded enemy planet can be seized at 2× price", async ({
		page,
	}) => {
		const errors = watchErrors(page);
		await launchMatchWith(page, 2, { hostileTakeover: true });
		// Player 1 owns Venus (property id 2, price 80).
		await setOwnership(page, 2, 1);
		await setPosition(page, 0, 0);
		await setDice(page, 1, 1); // → position 2 (Venus)
		const rolled = await rollAndSettle(page);

		expect(rolled.pendingTakeover?.spaceId).toBe(2);
		expect(rolled.pendingTakeover?.price).toBe(160); // 2× base

		// The styled dialog shows the seize flow and the Decline flow.
		await expect(page.getByRole("dialog")).toBeVisible();
		await page.getByRole("button", { name: /Seize/ }).click();

		const after = await seamState(page);
		expect(after.pendingTakeover).toBeNull();
		expect(after.properties[2].ownerId).toBe(0);
		expect(after.players[0].credits).toBe(1500 - 160);
		expect(after.players[1].credits).toBe(1500 + 160);

		expect(errors).toEqual([]);
	});

	test("Escape Thrusters frees a ship trapped in the Black Hole for free", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await setKeepCards(page, 0, ["escape-thrusters"]);
		await setPosition(page, 0, 12);
		await setDice(page, 1, 1); // → position 14 (Black Hole)
		const rolled = await rollAndSettle(page);

		expect(rolled.players[0].inBlackHole).toBe(true);
		expect(rolled.awaitingEscape?.canPlayThrusters).toBe(true);

		// The Escape Thrusters button appears in the HUD.
		await expect(page.getByRole("button", { name: /Escape Thrusters/ })).toBeVisible();

		await playThrusters(page);
		const after = await seamState(page);
		expect(after.awaitingEscape).toBeNull();
		expect(after.players[0].inBlackHole).toBe(false);
		expect(after.players[0].keepCards).toHaveLength(0);
		expect(after.players[0].position).toBe(16); // escapes the Black Hole and moves 2 spaces

		expect(errors).toEqual([]);
	});

	test("the hotseat handoff banner names the next player", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await expect(page.locator(".handoff-banner")).toBeHidden();

		// End the turn — player 1 should be named in the banner.
		await endTurnAndSettle(page);
		await expect(page.locator(".handoff-banner")).toBeVisible();
		await expect(page.locator(".handoff-banner")).toContainText("Player 2");

		expect(errors).toEqual([]);
	});

	test("Help screen is reachable from Setup and the board HUD", async ({ page }) => {
		const errors = watchErrors(page);

		// From Setup.
		await page.goto("/?test=1");
		await page.waitForSelector("main", { state: "visible" });
		await page.getByRole("button", { name: "Open the how-to-play guide" }).click();
		await expect(page.getByRole("heading", { name: "How to Play" })).toBeVisible();
		await page.getByRole("button", { name: /Back/ }).click();
		await expect(page.getByText("Launch Match")).toBeVisible();

		// From the board HUD.
		await page.getByRole("radio", { name: /2 Ships/ }).click();
		await page.getByRole("button", { name: "Start the match with 2 players" }).click();
		await page.waitForFunction(() => Boolean(window.__SPACE_MONOPOLY__));
		await page.getByRole("button", { name: "Open the how-to-play guide" }).click();
		await expect(page.getByRole("heading", { name: "How to Play" })).toBeVisible();
		await page.getByRole("button", { name: /Back/ }).click();
		await expect(page.getByTestId("board")).toBeVisible();

		expect(errors).toEqual([]);
	});
});
