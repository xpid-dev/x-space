import { expect, test } from "@playwright/test";
import {
	endTurn,
	expectCredits,
	expectDialog,
	expectNoDialog,
	expectShipAt,
	expectTrappedBadge,
	expectTurnOf,
	forceCard,
	launchFromSetup,
	openSetup,
	placePlayer,
	roll,
	setOwner,
	setTurn,
	snapshotSeam,
	startGameSeam,
	trackErrors,
	vegaTurn,
} from "./helpers";

/**
 * Milestone 3: interstellar card decks, keepable cards, Speed Modifiers,
 * the Help screen, and the hotseat turn-handoff banner. Every draw is forced
 * through the seam and every roll injects exact dice — fully deterministic.
 */

test("cosmic anomaly draws render the card dialog and apply the effect", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 7);

	// Nova rolls 1+1 onto space 4 (Cosmic Anomaly); force Solar Sail Bonus.
	await placePlayer(page, 0, 2);
	await forceCard(page, "cosmic-anomaly", 6);
	await roll(page, 1, 1);

	await expectDialog(page, "card");
	const dialog = page.locator('[data-dialog="card"]');
	await expect(dialog).toContainText("Solar Sail Bonus");
	await expect(dialog.locator("[data-dialog-effect]")).toHaveText("Collect 100 CR from the Bank.");
	await expect(dialog).toContainText("Cosmic Anomaly");

	await page.locator('[data-action="resolve-card"]').click();
	await expectNoDialog(page, "card");
	await expectCredits(page, 0, "1,600");

	expect(errors).toEqual([]);
});

test("hyperjump flies the ship to the Moon and opens the purchase prompt", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 7);

	await placePlayer(page, 0, 2);
	await forceCard(page, "cosmic-anomaly", 2); // Hyperjump → The Moon (27)
	await roll(page, 1, 1);
	await expectDialog(page, "card");
	await page.locator('[data-action="resolve-card"]').click();

	// The card-driven leg settles on the Moon: unowned → Buy prompt.
	await expectShipAt(page, 27, 0);
	await expectDialog(page, "buy");
	await page.locator('[data-action="pass"]').click();

	expect(errors).toEqual([]);
});

test("gravity surge drags the ship straight into the black hole", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 7);

	// Nova rolls 1+1 onto space 18 (Cosmic Anomaly); force Gravity Surge.
	await placePlayer(page, 0, 16);
	await forceCard(page, "cosmic-anomaly", 0);
	await roll(page, 1, 1);
	await expectDialog(page, "card");
	await page.locator('[data-action="resolve-card"]').click();

	// The card-driven pull captures the ship outright (no fuel option until
	// the next roll phase — covered by the movement spec).
	await expectShipAt(page, 14, 0);
	await expectTrappedBadge(page, 0, "0/3");

	expect(errors).toEqual([]);
});

test("escape thrusters are kept, shown on the panel, and play for a free escape", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 7);

	// Nova rolls 1+1 onto space 11 (Subspace Transmission); force the keepable.
	await placePlayer(page, 0, 9);
	await forceCard(page, "subspace-transmission", 1);
	await roll(page, 1, 1);
	await expectDialog(page, "card");
	await expect(page.locator('[data-dialog="card"]')).toContainText("Escape Thrusters");
	await page.locator('[data-action="resolve-card"]').click();

	// The card leaves the deck: the panel shows the held-thrusters chip.
	await expect(page.locator('[data-panel="0"] [data-thrusters]')).toBeVisible();

	// Hand the turn around, then trap Nova on the Black Hole.
	await endTurn(page);
	await vegaTurn(page);
	await placePlayer(page, 0, 12);
	await roll(page, 1, 1); // 12 + 2 = 14 → captured
	await expectTrappedBadge(page, 0, "0/3");

	// Cycle back to Nova's next roll phase (thrusters play during "roll");
	// park Vega somewhere card-space-free so her turn stays deterministic.
	await endTurn(page);
	await placePlayer(page, 1, 24);
	await roll(page, 1, 1); // 24 → 26, an unowned planet
	await expectDialog(page, "buy");
	await page.locator('[data-action="pass"]').click();
	await endTurn(page); // → Nova, roll phase, still trapped

	// Play the kept card: free escape, no fuel burned, chip consumed.
	await page.locator('[data-action="play-thrusters"]').click();
	await expect(page.locator('[data-panel="0"] [data-thrusters]')).toHaveCount(0);
	await expect(page.locator('[data-panel="0"]')).not.toContainText("Trapped");
	await expectCredits(page, 0, "1,500");

	// The freed ship rolls and moves normally.
	await roll(page, 1, 1);
	await expectShipAt(page, 16, 0);

	expect(errors).toEqual([]);
});

test("hostile takeover: seizing flips ownership and pays the rival 2× list", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 2, { hostileTakeover: true });

	// Vega owns unbuilt Venus; Nova rolls onto it.
	await setOwner(page, 2, 1);
	await roll(page, 1, 1);
	await expectDialog(page, "takeover");
	await expect(page.locator('[data-dialog="takeover"]')).toContainText("Venus");
	await expect(page.locator("[data-dialog-price]")).toContainText("200 CR");

	await page.locator('[data-action="seize-takeover"]').click();
	await expectNoDialog(page, "takeover");
	await expectCredits(page, 0, "1,300"); // 1,500 − 200
	await expectCredits(page, 1, "1,700"); // 1,500 + 200

	const snapshot = await snapshotSeam(page);
	const ownership = snapshot?.ownership as { owner: (number | null)[] };
	expect(ownership.owner[2]).toBe(0);

	expect(errors).toEqual([]);
});

test("hostile takeover: declining pays the rent toll instead", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 2, { hostileTakeover: true });

	await setOwner(page, 2, 1);
	await roll(page, 1, 1);
	await expectDialog(page, "takeover");
	await page.locator('[data-action="decline-takeover"]').click();
	await expectNoDialog(page, "takeover");

	// Venus base rent is 8 CR.
	await expectCredits(page, 0, "1,492");
	await expectCredits(page, 1, "1,508");

	const snapshot = await snapshotSeam(page);
	const ownership = snapshot?.ownership as { owner: (number | null)[] };
	expect(ownership.owner[2]).toBe(1); // Vega keeps it

	expect(errors).toEqual([]);
});

test("turn limit settles the match on net worth after round 20", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 4, { turnLimit: true });

	// Vega holds Europa (240 CR) → 1,740 net worth vs Nova's 1,500.
	await setOwner(page, 13, 1);
	await setTurn(page, 20);

	// Two harmless rounds: both players pass on Venus, then Vega wraps.
	await roll(page, 1, 1);
	await expectDialog(page, "buy");
	await page.locator('[data-action="pass"]').click();
	await endTurn(page);
	await roll(page, 1, 1);
	await expectDialog(page, "buy");
	await page.locator('[data-action="pass"]').click();
	await endTurn(page);

	await expectDialog(page, "victory");
	const dialog = page.locator('[data-dialog="victory"]');
	await expect(dialog).toContainText("Vega rules the solar system");
	await expect(dialog).toContainText("Round limit reached");

	expect(errors).toEqual([]);
});

test("quick start deals two planets to each captain at launch", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 9, { quickStart: true });

	const snapshot = await snapshotSeam(page);
	const ownership = snapshot?.ownership as { owner: (number | null)[] };
	const claimed = ownership.owner
		.map((owner, index) => ({ owner, index }))
		.filter((entry) => entry.owner !== null);
	expect(claimed).toHaveLength(4); // 2 players × 2 deals
	expect(new Set(claimed.map((entry) => entry.index)).size).toBe(4); // distinct spaces

	expect(errors).toEqual([]);
});

test("setup screen: custom callsign, color swap, icon, and modifiers reach the match", async ({
	page,
}) => {
	const errors = trackErrors(page);
	// Seam installed (?xspace-test) so the snapshot can verify the roster;
	// the match itself is launched through the real UI.
	await openSetup(page);

	// Custom callsign for player 1.
	await page.getByLabel("Player 1 callsign").fill("Zaphod");

	// Pick Magenta for slot 1 — Vega currently flies it, so they swap.
	await page.locator('[data-slot="0"]').getByRole("button", { name: "Magenta" }).click();
	await expect(
		page.locator('[data-slot="0"]').getByRole("button", { name: "Magenta" }),
	).toHaveAttribute("aria-pressed", "true");

	// Telescope silhouette for slot 1.
	await page.locator('[data-slot="0"]').getByRole("button", { name: "Telescope" }).click();

	// Enable Quick Start.
	await page.getByRole("switch", { name: "Quick Start modifier" }).click();

	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();

	// The match honors every choice.
	await expectTurnOf(page, "Zaphod");
	const snapshot = await snapshotSeam(page);
	const players = snapshot?.players as { name: string; shipColor: string; shipIcon: string }[];
	expect(players[0]!.name).toBe("Zaphod");
	expect(players[0]!.shipColor).toBe("magenta");
	expect(players[0]!.shipIcon).toBe("telescope");
	expect(players[1]!.shipColor).toBe("cyan"); // swapped out of magenta

	const ownership = snapshot?.ownership as { owner: (number | null)[] };
	expect(ownership.owner.filter((owner) => owner !== null)).toHaveLength(4);

	expect(errors).toEqual([]);
});

test("help screen opens from setup and from the board without disturbing the turn", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page, false);

	// From the Setup screen.
	await page.locator('[data-action="help"]').click();
	await expect(page.locator("[data-help]")).toBeVisible();
	await expect(page.locator("[data-help]")).toContainText("Mission Handbook");
	// The deck manifest is generated from the engine tables.
	await expect(page.locator('[data-help-section="decks"]')).toContainText("Gravity Surge");
	await expect(page.locator('[data-help-section="decks"]')).toContainText("Mining Dividend");
	await expect(page.locator('[data-help-section="modifiers"]')).toContainText("Hostile Takeover");
	await page.locator('[data-action="close-help"]').click();
	await expect(page.locator("[data-help]")).toHaveCount(0);

	// From the board HUD mid-match.
	await launchFromSetup(page, 2);
	await page.locator('[data-action="help"]').click();
	await expect(page.locator("[data-help]")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.locator("[data-help]")).toHaveCount(0);

	// The active turn is untouched: still Nova, still able to roll.
	await expectTurnOf(page, "Nova");
	await expect(page.locator('[data-action="roll"]')).toBeEnabled();

	expect(errors).toEqual([]);
});

test("turn-handoff banner announces the incoming captain", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 7);

	// Nova takes a harmless turn; the banner announces Vega.
	await roll(page, 1, 1);
	await expectDialog(page, "buy");
	await page.locator('[data-action="pass"]').click();
	await endTurn(page);

	const handoff = page.locator("[data-handoff]");
	await expect(handoff).toBeVisible();
	await expect(handoff).toContainText("Vega");

	// It lingers briefly, then retires on its own.
	await expect(handoff).toHaveCount(0, { timeout: 4000 });

	expect(errors).toEqual([]);
});
