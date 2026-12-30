/**
 * Economy & upgrades E2E (Milestone 2, docs/3-milestone-economy.md acceptance criteria).
 *
 * Determinism: `?seed=` pins the dice stream (same mulberry32 contract as movement.spec);
 * `?credits=` overrides commander 0's reserve to force a liquidation → bankruptcy →
 * victory flow. Seeds were searched offline against the pure engine
 * (.harness/scratch/seedsearch.ts) with the exact click policy used below:
 *   SEED_GROWTH  = 20 → P0 claims Ceres (8), later upgrades it, CASSINI-2 pays rent there.
 *   SEED_BANKRUPT = 23 → P0 (10 CR) is eliminated by rent; CASSINI-2 wins.
 *
 * All tests run under `prefers-reduced-motion: reduce`, so choreography collapses to
 * instant settles and dialogs open immediately (the mandated reduced-motion equivalent);
 * assertions wait on locators, never blind sleeps.
 */
import { expect, type Page, test } from "@playwright/test";
import { drainAuction } from "./auction-helpers";

const SETTLED = '[data-testid="board"][data-settled="true"]';

const SEED_GROWTH = 20;
const SEED_BANKRUPT = 23;

async function launch(page: Page, seed: number, crew = 2, credits?: number): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const query = credits !== undefined ? `?seed=${seed}&credits=${credits}` : `?seed=${seed}`;
	await page.goto(query);
	await page.getByTestId(`crew-${crew}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/** Roll for the active commander and wait for the (reduced-motion) settle. */
async function roll(page: Page): Promise<void> {
	await page.getByTestId("cta").click();
	await expect(page.locator(SETTLED)).toBeVisible({ timeout: 10_000 });
}

async function isVanguard(page: Page): Promise<boolean> {
	return ((await page.getByTestId("active-commander").textContent()) ?? "").startsWith("VANGUARD");
}

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test("buy prompt → ownership livery → outpost upgrade → rent transfer, end to end", async ({
	page,
}) => {
	// M7: declined claims drain Orbital Auctions inside the ≤24-turn rent loop —
	// extra headroom against the 30s default under parallel-worker load.
	test.setTimeout(60_000);
	const errors = trackErrors(page);
	await launch(page, SEED_GROWTH);

	let bought = false;
	let built = false;
	let rentSeen = false;
	let geometryChecked = false;

	for (let turn = 0; turn < 24 && !rentSeen; turn += 1) {
		await roll(page);
		// State-aware locator: a closed panel can linger mid-exit while another dialog is
		// open (M3 card draws), so only the open panel counts as an actionable prompt.
		const dialog = page.locator('[data-testid="action-dialog"][data-state="open"]');
		const cardDialog = page.getByTestId("card-dialog");
		const vanguard = await isVanguard(page);

		if (await cardDialog.isVisible().catch(() => false)) {
			// M3: acknowledge the drawn card — its effect applies and the turn ends.
			await page.getByTestId("dialog-card-ack").click();
		} else if (await dialog.isVisible()) {
			if (!geometryChecked) {
				// REV-1/QA-1 regression: the dialog panel must be centered in the viewport —
				// Tailwind's individual `translate` property composes with `transform`, so the
				// od-dialog keyframes must not re-apply translate(-50%,-50%) (double shift).
				geometryChecked = true;
				const viewport = page.viewportSize();
				expect(viewport).not.toBeNull();
				const box = await dialog.boundingBox();
				expect(box).not.toBeNull();
				if (box && viewport) {
					expect(box.x, "dialog left edge off-screen").toBeGreaterThanOrEqual(-1);
					expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
					expect(
						Math.abs(box.x + box.width / 2 - viewport.width / 2),
						"dialog not horizontally centered",
					).toBeLessThanOrEqual(2);
					const pass = await page.getByTestId("dialog-pass").boundingBox();
					expect(pass, "PASS button bounding box").not.toBeNull();
					if (pass) {
						expect(pass.x, "PASS button clipped left").toBeGreaterThanOrEqual(0);
						expect(pass.x + pass.width).toBeLessThanOrEqual(viewport.width);
					}
				}
			}
			if (
				await page
					.getByTestId("dialog-claim")
					.isVisible()
					.catch(() => false)
			) {
				// Buy prompt: VANGUARD-1 claims its first sector, then passes; CASSINI-2 always claims.
				if (!vanguard || !bought) {
					await page.getByTestId("dialog-claim").click();
					if (vanguard) {
						bought = true;
						// Ownership indicator: exactly one tile now flies the VANGUARD-1 livery.
						await expect(page.locator('[data-testid="board"] [data-owner="0"]')).toHaveCount(1);
					}
				} else {
					await page.getByTestId("dialog-pass").click();
					// M7: passed buy prompt → Orbital Auction; drop out (sector stays unowned).
					await drainAuction(page);
				}
			} else if (
				await page
					.getByTestId("dialog-build")
					.isVisible()
					.catch(() => false)
			) {
				// Upgrade prompt: VANGUARD-1 builds its first Outpost, then passes.
				if (vanguard && !built) {
					await page.getByTestId("dialog-build").click();
					built = true;
					await expect(
						page.locator('[data-testid="board"] [data-owner="0"] [data-structures="1"]'),
					).toBeVisible();
				} else {
					await page.getByTestId("dialog-pass").click();
				}
			} else {
				// Liquidation: the growth seed must never force it — fail loudly if it does.
				throw new Error("Unexpected liquidation prompt on the growth seed");
			}
		}

		rentSeen = ((await page.getByTestId("dispatch-log").textContent()) ?? "").includes(
			"rent transferred to VANGUARD-1",
		);
		if (rentSeen) {
			break;
		}

		await page.getByTestId("cta").click(); // END TURN
		await expect(page.getByTestId("cta")).toContainText("ROLL DICE");
	}

	expect(bought, "P0 never received a first buy prompt").toBe(true);
	expect(built, "P0 never upgraded its claimed sector").toBe(true);
	expect(rentSeen, "CASSINI-2 never paid rent to VANGUARD-1").toBe(true);
	// Rent is visible in the scrollable dispatch log in Orbital Operations voice.
	await expect(page.getByTestId("dispatch-log")).toContainText("rent transferred to VANGUARD-1");
	expect(errors).toEqual([]);
});

test("forced liquidation → bankruptcy elimination → victory debrief freezes the match", async ({
	page,
}) => {
	// M7: unaffordable landings open Orbital Auctions the loop must drain — extra
	// headroom for the 12-turn budget under parallel-worker load.
	test.setTimeout(60_000);
	const errors = trackErrors(page);
	// Commander 0 starts with 10 CR (E2E credits seam): the first rival rent bill is
	// unpayable → liquidation → bankruptcy → CASSINI-2 victory.
	await launch(page, SEED_BANKRUPT, 2, 10);

	let bankrupted = false;
	for (let turn = 0; turn < 12 && !bankrupted; turn += 1) {
		await roll(page);
		// M7: landing on an unclaimed sector VANGUARD-1 (10 CR) can't afford opens an
		// Orbital Auction instead of a claim prompt — drop out of the running; the
		// no-sale path keeps the sector dark and the bankruptcy plan intact.
		await drainAuction(page);
		const dialog = page.getByTestId("action-dialog");
		if (await dialog.isVisible()) {
			const vanguard = await isVanguard(page);
			if (vanguard) {
				await expect(page.getByTestId("dialog-bankrupt")).toBeVisible();
				await page.getByTestId("dialog-bankrupt").click();
				bankrupted = true;
			} else if (
				await page
					.getByTestId("dialog-claim")
					.isVisible()
					.catch(() => false)
			) {
				await page.getByTestId("dialog-claim").click();
			} else if (
				await page
					.getByTestId("dialog-build")
					.isVisible()
					.catch(() => false)
			) {
				// CASSINI-2 never upgrades in this scenario — pass the prompt through.
				await page.getByTestId("dialog-pass").click();
			} else if (
				await page
					.getByTestId("dialog-pay")
					.isEnabled()
					.catch(() => false)
			) {
				await page.getByTestId("dialog-pay").click();
			} else {
				await page.getByTestId("dialog-bankrupt").click();
			}
		}
		if (bankrupted) {
			break;
		}
		await page.getByTestId("cta").click(); // END TURN
		await expect(page.getByTestId("cta")).toContainText("ROLL DICE");
	}

	// Victory debrief: winner crest, callsign, and the eliminated chip marked OUT.
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("victory-name")).toHaveText("CASSINI-2");
	await expect(page.getByTestId("fleet-chip-0")).toHaveAttribute("data-bankrupt", "true");
	await expect(page.getByTestId("fleet-chip-0")).toContainText("OUT");

	// The match is frozen: the deck CTA reports completion and cannot be actioned.
	await expect(page.getByTestId("cta")).toBeDisabled();
	await expect(page.getByTestId("cta")).toContainText("MISSION COMPLETE");

	// Dismissing the debrief reveals the frozen board; the CTA re-opens it.
	await page.getByTestId("victory-review").click();
	await expect(page.getByTestId("victory-dialog")).toBeHidden();
	await expect(page.getByTestId("cta")).toContainText("VIEW DEBRIEF");
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	expect(errors).toEqual([]);
});
