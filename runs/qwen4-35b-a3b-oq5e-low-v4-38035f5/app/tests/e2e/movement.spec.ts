/**
 * Movement & rules E2E (Milestone 1).
 *
 * Determinism: the `?seed=` store seam pins the dice sequence for the whole match,
 * so every scenario below is precomputed offline against the pure engine (mulberry32 +
 * rollDiceAndMove). Seeds were searched so commander 0's roll totals hit exact targets;
 * commander 1's rolls consume the same stream but never affect commander 0's totals.
 *
 * No blind sleeps: every assertion waits on `data-settled` (choreography director) or
 * Playwright auto-retrying locators.
 */
import { expect, type Page, test } from "@playwright/test";
import { drainAuction } from "./auction-helpers";

const SETTLED = '[data-testid="board"][data-settled="true"]';
const UNSETTLED = '[data-testid="board"][data-settled="false"]';

/** Seeds from the offline search (see .harness/scratch/seeds.mjs rationale):
 *  2 → P0 rolls 7 (Wormhole Alpha); 25 → P0 rolls 9; 15146 → 12, 2, doubles 6;
 *  83250 → 7, 12, 12, 4; 237079 → 12, 12, 2, 5 (Earth flyby wrap). */
const SEED_WORM_ALPHA = 2;
const SEED_SIMPLE = 25;
const SEED_TRAP = 15146;
const SEED_WORM_BETA = 83250;
const SEED_WRAP = 237079;

async function launch(page: Page, seed: number, crew = 2): Promise<void> {
	await page.goto(`/?seed=${seed}`);
	await page.getByTestId(`crew-${crew}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/**
 * Milestone 2 introduced a decision gate: landing on an unowned property (or an
 * owned one for rent) freezes the CTA at "DECISION REQUIRED" until the prompt is
 * resolved. M1 scenarios assert pure movement/credits, so we DECLINE any pending
 * prompt to keep the match economy-neutral (no ownership → no rent → stable reserves).
 */
async function declinePromptIfPresent(page: Page): Promise<void> {
	// M3: card draws open the CardDialog (flip reveal) — acknowledge it; the effect is
	// terminal for the turn, so no economy prompt can follow.
	const cardDialog = page.getByTestId("card-dialog");
	if (await cardDialog.isVisible().catch(() => false)) {
		await page.getByTestId("dialog-card-ack").click();
		return;
	}
	const cta = page.getByTestId("cta");
	const text = (await cta.textContent()) ?? "";
	if (!text.includes("DECISION")) {
		return;
	}
	const dialog = page.getByTestId("action-dialog");
	await dialog.waitFor({ state: "visible", timeout: 5_000 });
	const pass = page.getByTestId("dialog-pass");
	if (await pass.isVisible()) {
		await pass.click();
		// M7: passing a buy prompt opens an Orbital Auction — drop out so the sector
		// stays unowned and the turn loop continues unchanged.
		await drainAuction(page);
		return;
	}
	const bankrupt = page.getByTestId("dialog-bankrupt");
	if (await bankrupt.isVisible()) {
		await bankrupt.click();
	}
}

/** Roll for the active commander and wait for the flight choreography to settle. */
async function roll(page: Page): Promise<void> {
	await page.getByTestId("cta").click();
	await expect(page.locator(SETTLED)).toBeVisible({ timeout: 10_000 });
	await declinePromptIfPresent(page);
}

/** Hand the bridge to the next commander. */
async function endTurn(page: Page): Promise<void> {
	await declinePromptIfPresent(page);
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("cta")).toContainText("ROLL DICE");
}

/** A full turn: roll, settle, end turn. */
async function playTurn(page: Page): Promise<void> {
	await roll(page);
	await endTurn(page);
}

function shipAt(page: Page, index: number, hull: string) {
	return page.locator(`[data-testid="bay-${index}"] [data-hull="${hull}"]`);
}

test("setup screen launches the selected crew size", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("crew-3").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	// All three ships dock at Earth (Sector 00) with the canonical starting reserve.
	await expect(page.locator('[data-testid="bay-0"] svg')).toHaveCount(3);
	await expect(page.getByTestId("active-credits")).toHaveText("1,500 CR");
});

test("full-motion roll tumbles, flies the ship tile-by-tile, and settles", async ({ page }) => {
	await launch(page, SEED_SIMPLE);
	await expect(shipAt(page, 0, "vanguard")).toHaveCount(1);

	await page.getByTestId("cta").click();
	// Choreography actually runs: the board reports unsettled during the flight.
	await expect(page.locator(UNSETTLED)).toBeVisible();
	await expect(page.locator(SETTLED)).toBeVisible({ timeout: 10_000 });

	// Seed 25 → commander 0 rolls 9: Earth (0) → Mars Relay (9).
	await expect(shipAt(page, 9, "vanguard")).toHaveCount(1);
	await expect(shipAt(page, 0, "vanguard")).toHaveCount(0);
	await expect(page.getByTestId("dice-total")).toContainText("9");
	await expect(page.getByTestId("dispatch-log")).toContainText("VANGUARD-1 rolled");
	await expect(page.getByTestId("dispatch-log")).toContainText("holds at");
	await declinePromptIfPresent(page);
	await expect(page.getByTestId("cta")).toContainText("END TURN");
});

test("reduced motion collapses the roll to an instant settle", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(page, SEED_SIMPLE);
	await page.getByTestId("cta").click();
	// No tumble, no flight: settled within the auto-retry window, ship still arrives.
	await expect(page.locator(SETTLED)).toBeVisible({ timeout: 1_500 });
	await expect(shipAt(page, 9, "vanguard")).toHaveCount(1);
	await expect(page.getByTestId("dice-total")).toContainText("9");
});

test("wrap-around Earth flyby credits exactly one +200 grant", async ({ page }) => {
	// Rules test: reduced motion keeps the 8-turn sequence inside the test timeout;
	// full-motion choreography is covered by the dedicated roll test below.
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(page, SEED_WRAP);
	// Commander 0 totals 12, 12, 2, 5 → 26 → 31 wraps past Earth once, landing on Sector 03.
	await playTurn(page); // P0 rolls 12 → Sector 12
	await playTurn(page); // P1
	await playTurn(page); // P0 rolls 12 → Sector 24
	await playTurn(page); // P1
	await roll(page); // P0 rolls 2 → Sector 26 (no wrap yet)
	await endTurn(page);
	await playTurn(page); // P1
	await roll(page); // P0 rolls 5 → Sector 31 → wraps Earth → Sector 03

	await expect(shipAt(page, 3, "vanguard")).toHaveCount(1);
	await expect(page.getByTestId("active-credits")).toHaveText("1,700 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText(
		"Earth Flyby: +200 CR Mission Grant credited.",
	);
});

test("Wormhole Alpha warps Earth-side ships to Beta without a grant", async ({ page }) => {
	await launch(page, SEED_WORM_ALPHA);
	await roll(page); // Seed 2 → commander 0 rolls 7 → lands on Wormhole Alpha

	await expect(shipAt(page, 21, "vanguard")).toHaveCount(1);
	await expect(shipAt(page, 7, "vanguard")).toHaveCount(0);
	await expect(page.getByTestId("active-credits")).toHaveText("1,500 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("warped via Wormhole Alpha");
});

test("Wormhole Beta returns to Alpha and pays the Mission Grant", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(page, SEED_WORM_BETA);
	// Commander 0 totals 7, 12, 12, 4: 0→7→(warp)21→5 (flyby +200)→17→21→(warp)7 (+200).
	await playTurn(page); // P0 rolls 7 → warp to Beta (21)
	await playTurn(page); // P1
	await playTurn(page); // P0 rolls 12 → passes Earth → Sector 05 (+200)
	await playTurn(page); // P1
	await roll(page); // P0 rolls 12 → Sector 17
	await endTurn(page);
	await playTurn(page); // P1
	await roll(page); // P0 rolls 4 → lands Beta (21) → warp to Alpha (7) +200

	await expect(shipAt(page, 7, "vanguard")).toHaveCount(1);
	await expect(page.getByTestId("active-credits")).toHaveText("1,900 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("warped via Wormhole Beta");
});

test("Black Hole traps the ship; doubles break the Event Horizon", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(page, SEED_TRAP);
	// Commander 0 totals 12, 2, doubles 6: Sector 12 → Sector 14 (trapped) → escape to 20.
	await roll(page); // P0 rolls 12 → Sector 12
	await endTurn(page);
	await playTurn(page); // P1
	await roll(page); // P0 rolls 2 → Sector 14: Event Horizon lock

	await expect(shipAt(page, 14, "vanguard")).toHaveCount(1);
	await expect(page.getByTestId("deck-status")).toContainText("Event Horizon lock");
	await expect(page.getByTestId("active-credits")).toHaveText("1,500 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("Event Horizon lock");
	await endTurn(page);
	await playTurn(page); // P1
	await roll(page); // P0 rolls doubles 6 → escapes to Sector 20

	await expect(shipAt(page, 20, "vanguard")).toHaveCount(1);
	await expect(shipAt(page, 14, "vanguard")).toHaveCount(0);
	await expect(page.getByTestId("active-credits")).toHaveText("1,500 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("breaks the Event Horizon");
});

test("board stays overflow-free and interactive on a phone viewport", async ({ page }) => {
	await launch(page, SEED_SIMPLE);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth + 2,
	);
	expect(overflow).toBe(false);
	// Touch targets: CTA and dice tray are comfortably tappable.
	const cta = await page.getByTestId("cta").boundingBox();
	expect(cta).not.toBeNull();
	if (!cta) {
		return;
	}
	expect(cta.height).toBeGreaterThanOrEqual(44);
	await roll(page);
	await expect(shipAt(page, 9, "vanguard")).toHaveCount(1);
});
