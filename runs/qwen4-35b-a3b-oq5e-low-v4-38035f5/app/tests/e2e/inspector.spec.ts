/**
 * Milestone 4 — Sector Tactical Dossier (Property Inspector) E2E
 * (docs/5-milestone-polish.md §2): clicking any board tile opens the read-only dossier
 * with the full rent schedule + owner, without disrupting the active turn. Runs on both
 * the desktop and the 390×844 touch project.
 */
import { expect, type Page, test } from "@playwright/test";
import { drainAuction } from "./auction-helpers";

const SEED_GROWTH = 20; // P0 rolls onto Ceres (08) → buy prompt on the first roll.

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test("clicking a tile opens the dossier with rent table and owner state", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	const activeBefore = await page.getByTestId("active-commander").textContent();

	// Mars (05) — unowned planetary sector.
	await page.getByTestId("tile-hit-5").click();
	const inspector = page.getByTestId("tile-inspector");
	await expect(inspector).toBeVisible();
	await expect(page.getByTestId("inspector-name")).toHaveText("Mars");
	await expect(page.getByTestId("inspector-rent-table")).toContainText("BASE CHARTER");
	await expect(page.getByTestId("inspector-rent-table")).toContainText("STARBASE");
	await expect(page.getByTestId("inspector-owner")).toContainText("UNCLAIMED");
	await expect(inspector).toContainText("SYSTEM BONUS — PAIR INCOMPLETE");
	await expect(inspector).toContainText("MORTGAGE VALUE · 50 CR");

	// Escape closes it and the active turn is untouched.
	await page.keyboard.press("Escape");
	await expect(inspector).toBeHidden();
	await expect(page.getByTestId("active-commander")).toHaveText(activeBefore ?? "");
	await expect(page.getByTestId("cta")).toContainText("ROLL DICE");
	expect(errors).toEqual([]);
});

test("dossier shows the live owner, tier, and rent on a claimed sector", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Claim Ceres (08), then inspect it.
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-claim").click();
	await expect(page.getByTestId("action-dialog")).toBeHidden();

	await page.getByTestId("tile-hit-8").click();
	const inspector = page.getByTestId("tile-inspector");
	await expect(inspector).toBeVisible();
	await expect(page.getByTestId("inspector-name")).toHaveText("Ceres");
	await expect(page.getByTestId("inspector-owner")).toContainText("VANGUARD-1");
	await expect(page.getByTestId("inspector-current-rent")).toContainText("LIVE RENT");
	await expect(page.getByTestId("inspector-pair")).toContainText("SYSTEM BONUS — PAIR INCOMPLETE");

	// The scrim click also dismisses (touch-friendly close path).
	await page.getByTestId("inspector-scrim").click({ position: { x: 10, y: 10 } });
	await expect(inspector).toBeHidden();
	expect(errors).toEqual([]);
});

test("dossier never disrupts a pending decision prompt", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();

	// The buy prompt's scrim blocks board tiles while a mandatory decision is open —
	// once resolved, the inspector works again without changing the turn state.
	await page.getByTestId("dialog-pass").click();
	await drainAuction(page);
	await expect(page.getByTestId("action-dialog")).toBeHidden();

	await page.getByTestId("tile-hit-8").click();
	await expect(page.getByTestId("tile-inspector")).toBeVisible();
	await expect(page.getByTestId("inspector-owner")).toContainText("UNCLAIMED");
	await page.getByTestId("inspector-close").click();
	await expect(page.getByTestId("tile-inspector")).toBeHidden();
	await expect(page.getByTestId("cta")).toContainText("END TURN");
	await expect(page.getByTestId("active-commander")).toHaveText("VANGUARD-1");
	expect(errors).toEqual([]);
});

test("dossier opens on corner and special spaces with their dispatch copy", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Black Hole (14) — hazard copy.
	await page.getByTestId("tile-hit-14").click();
	await expect(page.getByTestId("inspector-name")).toHaveText("Black Hole");
	await expect(page.getByTestId("tile-inspector")).toContainText("Event Horizon lock");
	await page.keyboard.press("Escape");

	// Wormhole Beta (21) — twin-portal copy.
	await page.getByTestId("tile-hit-21").click();
	await expect(page.getByTestId("inspector-name")).toHaveText("Wormhole Beta");
	await expect(page.getByTestId("tile-inspector")).toContainText("Twin portal pair");
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("tile-inspector")).toBeHidden();
	expect(errors).toEqual([]);
});
