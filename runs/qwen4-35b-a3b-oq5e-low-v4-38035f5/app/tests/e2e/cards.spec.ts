/**
 * Milestone 3 — interstellar card draw E2E (docs/4-milestone-twists.md §1).
 *
 * Determinism: `?seed=27` pins the dice stream (first roll = 4 → Sector 04, Cosmic
 * Anomaly) and the derived deck stream makes the first drawn card deterministic:
 * **Cosmic Ray Surge — collect 120 CR** (searched via .harness/scratch/m3seeds.mjs).
 * Reduced motion collapses the 3D flip to an instant reveal; assertions wait on
 * locators, never blind sleeps.
 */
import { expect, type Page, test } from "@playwright/test";

const SEED_CARD = 27;

async function launch(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_CARD}`);
	await page.getByTestId("crew-2").click();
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

test("card space draws a styled card dialog with the deterministic deck face", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page);

	await page.getByTestId("cta").click();
	const dialog = page.getByTestId("card-dialog");
	await expect(dialog).toBeVisible();
	await expect(page.getByTestId("card-deck")).toHaveText("COSMIC ANOMALY");
	await expect(page.getByTestId("card-title")).toHaveText("Cosmic Ray Surge");
	await expect(page.getByTestId("card-summary")).toContainText("collect 120 CR");
	// The effect has NOT applied yet — acknowledgment is the decision point.
	await expect(page.getByTestId("active-credits")).toHaveText("1,500 CR");
	// The economy dialog never stacks over the card reveal.
	await expect(page.getByTestId("action-dialog")).toBeHidden();
	expect(errors).toEqual([]);
});

test("acknowledging the card applies its effect, cycles the deck, and ends the turn", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await launch(page);

	await page.getByTestId("cta").click();
	await expect(page.getByTestId("card-dialog")).toBeVisible();
	await page.getByTestId("dialog-card-ack").click();
	await expect(page.getByTestId("card-dialog")).toBeHidden();

	// Effect applied: +120 CR telemetry bounty; dispatch log carries the transmission.
	await expect(page.getByTestId("active-credits")).toHaveText("1,620 CR");
	const log = page.getByTestId("dispatch-log");
	await expect(log).toContainText("Cosmic Ray Surge");
	await expect(log).toContainText("collects 120 CR");
	await expect(log).toContainText("Transmission received");

	// Card effects are terminal for the turn: no buy/rent prompt follows, END TURN is live.
	await expect(page.getByTestId("action-dialog")).toBeHidden();
	await expect(page.getByTestId("cta")).toContainText("END TURN");
	expect(errors).toEqual([]);
});

test("card flip runs the 3D reveal machinery at full motion", async ({ page }) => {
	// No reduced-motion emulation: the flip wrapper and sheen sweep must exist and animate.
	await page.goto(`/?seed=${SEED_CARD}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	await page.getByTestId("cta").click();
	const dialog = page.getByTestId("card-dialog");
	await expect(dialog).toBeVisible();
	// The 3D flip wrapper (rotateY keyframes) and the specular sheen sweep are mounted.
	await expect(dialog.locator(".od-card-inner")).toBeAttached();
	await expect(dialog.locator(".od-card-sheen")).toBeAttached();
	await expect(dialog.locator(".od-card-back svg")).toBeAttached();
	await expect(page.getByTestId("card-title")).toHaveText("Cosmic Ray Surge");
});
