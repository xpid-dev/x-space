/**
 * Milestone 3 — Setup screen, Flight Manual, and turn-handoff E2E
 * (docs/4-milestone-twists.md §2–§4). Determinism: `?seed=` pins the dice stream;
 * seeds were searched offline against the pure engine (.harness/scratch/m3seeds.mjs).
 * All tests run under `prefers-reduced-motion: reduce` (instant settles); assertions
 * wait on locators, never blind sleeps.
 */
import { expect, type Page, test } from "@playwright/test";

const SEED_CARD = 27; // P0 rolls 4 → Sector 04 (Cosmic Anomaly) on the first roll.

async function launch(page: Page, seed?: number, crew = 2): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(seed !== undefined ? `/?seed=${seed}` : "/");
	await page.getByTestId(`crew-${crew}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

function trackErrors(page: import("@playwright/test").Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test("setup carries custom callsigns, hulls, and liveries into the match", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?seed=27");

	// Custom callsign + hull class + livery swatch on seat 0.
	await page.getByTestId("seat-name-0").fill("NOVA");
	await page.getByTestId("seat-0-hull-cassini").click();
	await page.getByTestId("seat-0-color-3").click();
	await expect(page.getByTestId("seat-0")).toHaveAttribute("style", /#c59bff/);

	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("active-commander")).toHaveText("NOVA");
	// Seat 1 keeps the default roster seat (canonical reserve, docked at Earth).
	await expect(page.getByTestId("fleet-chip-1")).toContainText("1,500");
	expect(errors).toEqual([]);
});

test("Quick Start modifier deals two sectors per commander at launch", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?seed=27");
	await page.getByTestId("modifier-quickstart").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.locator('[data-testid="board"] [data-owner="0"]')).toHaveCount(2);
	await expect(page.locator('[data-testid="board"] [data-owner="1"]')).toHaveCount(2);
});

test("Flight Manual opens from Setup, closes via Escape and the CTA, board untouched", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");

	await page.getByTestId("setup-help").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();
	await expect(page.getByTestId("help-screen")).toContainText("FLIGHT MANUAL");
	await expect(page.getByTestId("help-screen")).toContainText("Hostile Takeover");
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("help-screen")).toBeHidden();

	await page.getByTestId("setup-help").click();
	await page.getByTestId("help-close").click();
	await expect(page.getByTestId("help-screen")).toBeHidden();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	expect(errors).toEqual([]);
});

test("Flight Manual opens from the board HUD without unmounting the match", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, SEED_CARD);

	await page.getByTestId("help-button").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();
	// The board stays mounted underneath — the active turn is preserved.
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("active-commander")).toBeVisible();
	await page.getByTestId("help-close").click();
	await expect(page.getByTestId("help-screen")).toBeHidden();
	expect(errors).toEqual([]);
});

test("turn-handoff banner announces the incoming commander after END TURN", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page, SEED_CARD);

	// Roll onto the card tile, acknowledge, then hand the bridge over.
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("card-dialog")).toBeVisible();
	await page.getByTestId("dialog-card-ack").click();
	await expect(page.getByTestId("cta")).toContainText("END TURN");

	await page.getByTestId("cta").click();
	const banner = page.getByTestId("turn-banner");
	await expect(banner).toBeVisible();
	await expect(page.getByTestId("turn-banner-name")).toHaveText("CASSINI-2");
	// QA-3 regression (axe label-content-name-mismatch): the accessible name must
	// include the visible kicker/CTA text so voice control + screen readers match.
	await expect(banner).toHaveAttribute("aria-label", /COMMAND TRANSFER/);
	await expect(banner).toHaveAttribute("aria-label", /THE BRIDGE IS YOURS/);
	// Dismissible early by activation.
	await banner.click();
	await expect(banner).toBeHidden();
	expect(errors).toEqual([]);
});

test("turn-handoff banner auto-dismisses after its hold without any interaction", async ({
	page,
}) => {
	// QA-1 regression: the hold timer must survive effect re-runs (every engine
	// transition replaces the state object) and glide out on its own — the banner
	// must never stay pinned over the board until tapped.
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?seed=27");
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	const banner = page.getByTestId("turn-banner");
	// M4-R1 regression (probe CONTROL_OVERLAP): no transfer banner before the first
	// handoff — the opening commander is announced by the Command Deck, and a
	// top-pinned banner would overlap the top row's dossier buttons.
	await expect(banner).toHaveCount(0);

	// Same choreography on a real handoff: announce player 2, then let it expire alone.
	// (seed 27 rolls onto the card tile — acknowledge the draw, then END TURN.)
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("card-dialog")).toBeVisible();
	await page.getByTestId("dialog-card-ack").click();
	await expect(page.getByTestId("cta")).toContainText("END TURN");
	await page.getByTestId("cta").click();
	await expect(banner).toBeVisible();
	await expect(page.getByTestId("turn-banner-name")).toHaveText("CASSINI-2");
	await expect(banner).toBeHidden({ timeout: 4_000 });
});

test("phone first viewport keeps the LAUNCH MISSION CTA above the fold", async ({ page }) => {
	// QA-1 regression (carried over from M4, blocking in M5 R1): at 390x844 the
	// primary entry action must sit inside the first viewport on load — no ~330px
	// scroll hunt. The optional modifier/graphics parameter block and footer defer
	// below the CTA via flex reordering (setup-screen.css @media max-width 480px).
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	const button = page.getByTestId("launch-mission");
	await expect(button).toBeVisible();
	const box = await button.boundingBox();
	expect(box).not.toBeNull();
	if (!box) {
		return;
	}
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.y + box.height).toBeLessThanOrEqual(844);
});

test("Setup ship-customization controls meet the 44px touch minimum on mobile", async ({
	page,
}) => {
	// QA-2 regression: livery swatches, hull buttons, and the callsign input must
	// clear the 44x44px touch gate at phone widths (pointer:coarse or <=480px).
	// QA-4 regression: the speed-modifier switches clear the gate themselves too
	// (hit area grows via .mod-switch while the visible pill stays 36x20).
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	const targets = [
		"seat-name-0",
		"seat-0-hull-vanguard",
		"seat-0-hull-aegis",
		"seat-0-color-0",
		"seat-0-color-7",
		"seat-0-controller-human",
		"seat-0-controller-ai",
		"modifier-quickstart",
		"modifier-turnlimit",
		"modifier-hostile-takeover",
	] as const;
	for (const testid of targets) {
		const locator = page.getByTestId(testid);
		await locator.scrollIntoViewIfNeeded();
		const box = await locator.boundingBox();
		expect(box, `${testid} has a box`).not.toBeNull();
		expect(box?.width ?? 0, `${testid} width >= 44`).toBeGreaterThanOrEqual(44);
		expect(box?.height ?? 0, `${testid} height >= 44`).toBeGreaterThanOrEqual(44);
	}
});
