import { expect, test } from "@playwright/test";
import { endTurn, expectTokenAt, launchGame, rollAndSettle, token, trackErrors } from "./helpers";

/**
 * Milestone 1 movement E2E: setup-first flow, clockwise movement, wrap-around
 * + Earth grant, both wormholes, Black Hole trap/stay/release — all against
 * the built preview with deterministic `?rolls=` dice and zero console/page
 * errors. Runs at desktop and mobile (touch) projects.
 */

test("setup → board with 2 commanders; ships dock at Earth", async ({ page }) => {
	const errors = trackErrors(page);
	await launchGame(page, 2);
	await expectTokenAt(page, 0, 0);
	await expectTokenAt(page, 1, 0);
	await expect(page.locator("[data-dice-tray]")).toBeVisible();
	expect(errors).toEqual([]);
});

test("seat 0 cannot drop crew below two; LAUNCH MISSION always starts", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await expect(page.locator("[data-setup-screen]")).toBeVisible();
	// Seat 0 alone would mean a 1-commander match — the readout must floor at 2.
	await page.locator('[data-seat="0"]').click();
	await expect(page.locator(".seat-count")).toHaveText("2 COMMANDERS DEPLOYED");
	await page.locator('[data-seat="0"]').click();
	await expect(page.locator(".seat-count")).toHaveText("2 COMMANDERS DEPLOYED");
	await page.locator('[data-action="launch"]').click();
	await expect(page.locator("[data-board-screen]")).toBeVisible();
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
	expect(errors).toEqual([]);
});

test("every roll re-keys the dice tray so the tumble animation restarts", async ({ page }) => {
	const errors = trackErrors(page);
	await launchGame(page, 2, "/?rolls=2,3|4,4");
	await rollAndSettle(page);
	const dice = page.locator(".die:not(.die--idle)");
	await expect(dice).toHaveCount(2);
	await expect(page.locator(".die--tumble")).toHaveCount(2);
	// Stamp the roll-1 nodes; roll 2 must replace them (re-keyed on seq),
	// so the tumble + badge-lock animations restart instead of snapping.
	await dice.evaluateAll((els) => {
		for (const el of els) el.setAttribute("data-stamp", "roll-1");
	});
	await page.locator("[data-dice-total]").evaluate((el) => el.setAttribute("data-stamp", "roll-1"));
	await endTurn(page);
	await rollAndSettle(page);
	await expect(dice).toHaveCount(2);
	await expect(dice.first()).not.toHaveAttribute("data-stamp");
	await expect(page.locator(".die--tumble")).toHaveCount(2);
	await expect(page.locator("[data-dice-total]")).not.toHaveAttribute("data-stamp");
	await expect(page.locator("[data-dice-total]")).toHaveAttribute("data-dice-total", "8");
	expect(errors).toEqual([]);
});

test("rolls move the active ship tile-by-tile to the settled sector", async ({ page }) => {
	const errors = trackErrors(page);
	await launchGame(page, 2, "/?rolls=2,3|4,4");
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 5); // 0 + (2+3) = 5
	await expect(page.locator("[data-dice-total]")).toHaveAttribute("data-dice-total", "5");
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 8); // 0 + (4+4) = 8, doubles
	expect(errors).toEqual([]);
});

test("wrap-around past Earth pays the grant exactly once", async ({ page }) => {
	const errors = trackErrors(page);
	// P0: 6,6 → 12 · P1: 2,3 → 5 · P0: 6,6 → 24 · P1: 1,2 → 8 · P0: 3,3 → 30 → 2 (passes Earth).
	await launchGame(page, 2, "/?rolls=6,6|2,3|6,6|1,2|3,3");
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 5);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 24);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 8);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 2);
	await expect(page.locator("[data-dispatch-log]")).toContainText("Earth Flyby: +200 CR");
	await expect(page.locator("[data-command-deck]")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 → 21 without an Earth grant", async ({ page }) => {
	const errors = trackErrors(page);
	await launchGame(page, 2, "/?rolls=3,4");
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 21); // 0 + 7 = 7 → warp → 21
	await expect(page.locator("[data-dispatch-log]")).toContainText("warped via Wormhole Alpha");
	await expect(page.locator("[data-command-deck]")).toContainText("1,500 CR"); // no grant on 7 → 21
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 → 7 with the Earth flyby grant", async ({ page }) => {
	const errors = trackErrors(page);
	// P0: 1,1 → 2 · P1: 6,6 → 12 · P0: 1,2 → 5 · P1: 6,3 = 9 → 21 → warp → 7 (+200).
	await launchGame(page, 2, "/?rolls=1,1|6,6|1,2|6,3");
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 2);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 12);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 5);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 7); // landed 21 → warped to 7
	await expect(page.locator("[data-dispatch-log]")).toContainText("warped via Wormhole Beta");
	await expect(page.locator("[data-dispatch-log]")).toContainText("Earth Flyby: +200 CR");
	await expect(page.locator("[data-command-deck]")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, holds non-doubles, and releases on doubles", async ({ page }) => {
	const errors = trackErrors(page);
	// P0: 6,6 → 12 · P1: 2,3 → 5 · P0: 1,1 → 14 (trap) · P1: 4,4 → 13 ·
	// P0 trapped: 2,3 holds · P1 idle: 1,2 → 16 · P0 trapped: 3,3 doubles → freed.
	await launchGame(page, 2, "/?rolls=6,6|2,3|1,1|4,4|2,3|1,2|3,3");
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 5);
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 14); // trapped
	await expect(page.locator("[data-command-deck]")).toContainText("EVENT HORIZON");
	await expect(page.locator("[data-dispatch-log]")).toContainText("Event Horizon lock");
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 13); // 5 + 8 = 13
	await endTurn(page);
	// Trapped turn: non-doubles → stays trapped.
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 14);
	await expect(page.locator("[data-dispatch-log]")).toContainText("remains trapped");
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 16); // 13 + 3 = 16
	await endTurn(page);
	// Trapped turn again: doubles → freed and moved by 6.
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 20); // 14 + 6 = 20
	await expect(page.locator("[data-dispatch-log]")).toContainText("broke the Event Horizon lock");
	expect(errors).toEqual([]);
});

test("4 commanders rotate turns correctly", async ({ page }) => {
	const errors = trackErrors(page);
	await launchGame(page, 4, "/?rolls=2,3|4,4|1,1|6,6|3,3");
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 5); // 2+3 = 5
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 8); // 4+4 = 8
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 2, 2); // 1+1 = 2
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 3, 12); // 6+6 = 12
	await endTurn(page);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 11); // 5 + 6 = 11
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("collapses choreography to instant settled state", async ({ page }) => {
		const errors = trackErrors(page);
		await launchGame(page, 2, "/?rolls=3,4");
		await rollAndSettle(page);
		await expectTokenAt(page, 0, 21); // warp still resolves, just instantly
		await expect(page.locator("[data-dice-total]")).toHaveAttribute("data-dice-total", "7");
		// Every token reports settled without waiting out animated beats.
		for (const id of [0, 1]) {
			await expect(token(page, id)).toHaveAttribute("data-settled", "true");
		}
		expect(errors).toEqual([]);
	});
});
