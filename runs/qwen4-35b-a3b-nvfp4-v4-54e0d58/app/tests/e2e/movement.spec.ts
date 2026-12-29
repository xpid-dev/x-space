import { expect, test } from "@playwright/test";
import {
	boot,
	creditsOf,
	queueDice,
	roll,
	setNextCardDraws,
	startMatch,
	takeTurn,
	token,
	trackErrors,
} from "./helpers";

/**
 * Movement E2E against the built preview, at desktop AND mobile viewports.
 * Determinism comes from the typed window.__xspace seam (?test=1): we enqueue
 * exact dice rolls and assert settled token attributes — never blind sleeps.
 * Landing prompts (M2) are resolved as economically neutral passes.
 */

test.describe("movement", () => {
	test("setup is the entry screen; the board fills the viewport with no overflow", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);

		// Setup is the first screen — there is no path straight to the board.
		await expect(page.getByRole("button", { name: "Start Match" })).toBeVisible();
		await expect(page.locator(".tile")).toHaveCount(0);

		// Crew-size controls stay touch-friendly (≥44px) on every viewport.
		const twoBtn = await page.getByRole("radio", { name: "2", exact: true }).boundingBox();
		expect(twoBtn?.width ?? 0).toBeGreaterThanOrEqual(44);
		expect(twoBtn?.height ?? 0).toBeGreaterThanOrEqual(44);

		await startMatch(page, 2);
		await expect(page.locator(".tile")).toHaveCount(28);
		await expect(token(page, "p1")).toHaveAttribute("data-space", "0");
		await expect(token(page, "p2")).toHaveAttribute("data-space", "0");

		// Zero horizontal overflow.
		const overflow = await page.evaluate(
			() =>
				document.documentElement.scrollWidth <= window.innerWidth &&
				document.body.scrollWidth <= window.innerWidth,
		);
		expect(overflow).toBe(true);
		expect(errors).toEqual([]);
	});

	test("ships move, wrap around Earth and collect the mission grant", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		// Determinism: the decks shuffle with the platform RNG. P2's first
		// anomaly landing (space 18) must not draw a card that moves or traps
		// it — force an inert grant ("Collect 50 cr.") so the scripted paths,
		// turn comments, and the single "Mission Grant" log line all hold.
		await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]);
		await queueDice(page, [
			[3, 3], // P1 0 → 6
			[1, 1], // P2 0 → 2
			[2, 4], // P1 6 → 12
			[5, 5], // P2 2 → 12 (shared tile: 2×2 sub-grid)
			[1, 2], // P1 12 → 15
			[3, 3], // P2 12 → 18
			[5, 6], // P1 15 → 26
			[2, 2], // P2 18 → 22
			[3, 4], // P1 26 → 33 → 5, passing Earth: +200
		]);

		for (let i = 0; i < 4; i += 1) await takeTurn(page);
		// Mid-flow check: both ships settled on space 12 without overlapping slots.
		await expect(token(page, "p1")).toHaveAttribute("data-space", "12");
		await expect(token(page, "p2")).toHaveAttribute("data-space", "12");
		for (let i = 0; i < 4; i += 1) await takeTurn(page);

		await roll(page); // P1's wrap-around roll
		await expect(token(page, "p1")).toHaveAttribute("data-space", "5");
		expect(await creditsOf(page, "p1")).toBe(1700);
		await expect(page.getByText("Mission Grant")).toBeVisible();
		await page.getByRole("button", { name: "End Turn" }).click();
		expect(errors).toEqual([]);
	});

	test("wormholes warp both directions; only the Beta warp pays Earth", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		// Determinism: inert forced anomaly draw for P2's space-4 landing.
		await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]);
		await queueDice(page, [
			[3, 4], // P1 0 → 7 (Alpha) → warp → 21, no grant
			[1, 1], // P2 0 → 2
			[1, 2], // P1 21 → 24 (small roll: does not pass Earth)
			[1, 1], // P2 2 → 4
			[2, 2], // P1 24 → 28 → 0: lands on Earth, +200
			[1, 1], // P2 4 → 6
			[4, 5], // P1 0 → 9
			[1, 1], // P2 6 → 8
			[5, 5], // P1 9 → 19
			[1, 1], // P2 8 → 10
			[1, 1], // P1 19 → 21 (Beta) → warp → 7, passing Earth: +200
		]);

		await roll(page); // P1 lands on Alpha and warps
		await expect(token(page, "p1")).toHaveAttribute("data-space", "21");
		expect(await creditsOf(page, "p1")).toBe(1500);
		await page.getByRole("button", { name: "End Turn" }).click();

		for (let i = 0; i < 9; i += 1) await takeTurn(page);
		await roll(page); // P1 lands on Beta and warps home past Earth
		await expect(token(page, "p1")).toHaveAttribute("data-space", "7");
		expect(await creditsOf(page, "p1")).toBe(1900);
		expect(errors).toEqual([]);
	});

	test("the Black Hole traps, holds non-doubles rolls and releases on doubles", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		// Determinism: inert forced anomaly draw for P2's space-4 landing.
		await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]);
		await queueDice(page, [
			[3, 3], // P1 0 → 6
			[1, 1], // P2 0 → 2
			[2, 4], // P1 6 → 12
			[1, 1], // P2 2 → 4
			[1, 1], // P1 12 → 14: TRAPPED
			[1, 1], // P2 4 → 6
			[2, 3], // P1 trapped turn 1 (non-doubles)
			[1, 1], // P2 6 → 8
			[4, 4], // P1 doubles: escape → 14 + 8 = 22
		]);

		for (let i = 0; i < 4; i += 1) await takeTurn(page);
		await roll(page); // trap
		await expect(token(page, "p1")).toHaveAttribute("data-space", "14");
		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "true");
		// Exact match: the persistent log also contains "Caught in the Event Horizon!".
		await expect(page.getByText("Event Horizon", { exact: true })).toBeVisible();
		await expect(page.getByRole("button", { name: /Pay Fuel/ })).toBeVisible();
		await page.getByRole("button", { name: "End Turn" }).click();

		await takeTurn(page); // P2
		await roll(page); // trapped turn 1
		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "true");
		await expect(token(page, "p1")).toHaveAttribute("data-space", "14");
		await page.getByRole("button", { name: "End Turn" }).click();

		await takeTurn(page); // P2
		await roll(page); // doubles escape
		await expect(token(page, "p1")).toHaveAttribute("data-space", "22");
		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "false");
		expect(await creditsOf(page, "p1")).toBe(1500);
		expect(errors).toEqual([]);
	});

	test("the Black Hole auto-pays fuel on the third trapped turn", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		// Determinism: inert forced anomaly draw for P2's space-4 landing.
		await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]);
		await queueDice(page, [
			[3, 3], // P1 0 → 6
			[1, 1], // P2 0 → 2
			[2, 4], // P1 6 → 12
			[1, 1], // P2 2 → 4
			[1, 1], // P1 12 → 14: TRAPPED
			[1, 1], // P2 4 → 6
			[2, 3], // P1 trapped turn 1
			[1, 1], // P2 6 → 8
			[1, 2], // P1 trapped turn 2
			[1, 1], // P2 8 → 10
			[3, 5], // P1 trapped turn 3: auto-pay + release in place
		]);

		for (let i = 0; i < 4; i += 1) await takeTurn(page);
		await roll(page); // trap
		await page.getByRole("button", { name: "End Turn" }).click();
		await takeTurn(page); // P2
		await roll(page); // turn 1
		await page.getByRole("button", { name: "End Turn" }).click();
		await takeTurn(page); // P2
		await roll(page); // turn 2
		await page.getByRole("button", { name: "End Turn" }).click();
		await takeTurn(page); // P2
		await roll(page); // turn 3: auto-release
		await expect(token(page, "p1")).toHaveAttribute("data-space", "14");
		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "false");
		expect(await creditsOf(page, "p1")).toBe(1400);
		expect(errors).toEqual([]);
	});

	test("paying fuel releases in place and ends the turn", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		// Determinism: inert forced anomaly draw for P2's space-4 landing.
		await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]);
		await queueDice(page, [
			[3, 3], // P1 0 → 6
			[1, 1], // P2 0 → 2
			[2, 4], // P1 6 → 12
			[1, 1], // P2 2 → 4
			[1, 1], // P1 12 → 14: TRAPPED
		]);

		for (let i = 0; i < 4; i += 1) await takeTurn(page);
		await roll(page); // trap
		await expect(page.getByRole("button", { name: /Pay Fuel/ })).toBeVisible();

		await page.getByRole("button", { name: /Pay Fuel/ }).click();
		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "false");
		expect(await creditsOf(page, "p1")).toBe(1400);
		await expect(page.getByRole("button", { name: "End Turn" })).toBeVisible();

		await page.getByRole("button", { name: "End Turn" }).click();
		await expect(page.locator(".hud-pilot-name")).toHaveText("Orion");
		expect(errors).toEqual([]);
	});

	test("prefers-reduced-motion renders moves instantly", async ({ page }) => {
		const errors = trackErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[2, 3]]);

		await roll(page);
		const duration = await token(page, "p1").evaluate(
			(el) => getComputedStyle(el).transitionDuration,
		);
		expect(duration).toBe("0s");
		await expect(token(page, "p1")).toHaveAttribute("data-space", "5");
		expect(errors).toEqual([]);
	});
});
