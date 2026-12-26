import { expect, test } from "@playwright/test";
import {
	collectErrors,
	dismissOnLandingDialogs,
	replay,
	runScript,
	type Script,
	startGame,
} from "./helpers";

/**
 * Milestone 5 — Optional Enhanced Graphics.
 *
 * Covers the persisted Graphics Mode toggle (seamless mid-game switch with
 * no state loss), reduced-motion defaults/kill-switch, the animated
 * backdrop, and the enhanced event effects — with zero console/page errors.
 */

test("reduced motion defaults to Classic HUD; enhanced opt-in is inert under the kill-switch", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startGame(page, 44, 2);

	const toggle = page.getByTestId("graphics-toggle");
	await expect(toggle).toBeVisible();
	// Reduced motion → default Classic, and the opt-in stays inert.
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await expect(toggle).toHaveAttribute("data-active", "false");
	await expect(page.getByTestId("starfield")).toHaveCount(0);

	await toggle.click();
	// The preference flips and persists…
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	// …but the kill-switch keeps Enhanced inert.
	await expect(toggle).toHaveAttribute("data-active", "false");
	await expect(page.getByTestId("starfield")).toHaveCount(0);

	// A warp move: no effects fire under the kill-switch.
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await dismissOnLandingDialogs(page);
	await expect(page.getByTestId("effect-warp-flash")).toHaveCount(0);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);

	// Clean up the persisted preference so later tests see the default.
	await toggle.click();
});

test("toggling mid-game keeps game state — seed, credits, tokens, and log are unchanged", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await startGame(page, 44, 2);

	const seedBefore = await page.getByTestId("seed-badge").textContent();
	const playerBefore = await page.getByTestId("hud-player").textContent();
	const creditsBefore = await page.getByTestId("hud-credits").textContent();
	const tokenBefore = await page.getByTestId("token-0").getAttribute("data-space");
	const logBefore = await page.getByTestId("hud-log").textContent();

	const toggle = page.getByTestId("graphics-toggle");
	const wasEnhanced = (await toggle.getAttribute("aria-pressed")) === "true";
	if (!wasEnhanced) {
		await toggle.click();
	}
	await expect(toggle).toHaveAttribute("data-active", "true");
	await expect(page.getByTestId("starfield")).toBeVisible();

	// State must be untouched — the toggle is view-only.
	await expect(page.getByTestId("seed-badge")).toHaveText(seedBefore ?? "");
	await expect(page.getByTestId("hud-player")).toHaveText(playerBefore ?? "");
	await expect(page.getByTestId("hud-credits")).toHaveText(creditsBefore ?? "");
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-space", tokenBefore ?? "0");
	await expect(page.getByTestId("hud-log")).toHaveText(logBefore ?? "");

	// Toggling off removes the backdrop — canvas destroyed, loop cancelled.
	await toggle.click();
	await expect(toggle).toHaveAttribute("data-active", "false");
	await expect(page.getByTestId("starfield")).toHaveCount(0);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("enhanced warp move fires the hyperspace streak and the backdrop is live", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await startGame(page, 44, 2);

	const toggle = page.getByTestId("graphics-toggle");
	if ((await toggle.getAttribute("aria-pressed")) !== "true") {
		await toggle.click();
	}
	await expect(toggle).toHaveAttribute("data-active", "true");
	await expect(page.getByTestId("starfield")).toBeVisible();

	// Seed 44, first roll: P1 travels to Wormhole Alpha (7) and warps to 21.
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("effect-warp-flash")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await dismissOnLandingDialogs(page);

	const expected = replay(44, 2, ["roll"]);
	await expect(page.getByTestId("token-0")).toHaveAttribute(
		"data-space",
		String(expected.final.players[0].position),
	);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("earth flyby pays the Mission Grant badge — +200 CR, targeting Earth", async ({ page }) => {
	const errors = collectErrors(page);
	await startGame(page, 44, 2);

	const toggle = page.getByTestId("graphics-toggle");
	if ((await toggle.getAttribute("aria-pressed")) !== "true") {
		await toggle.click();
	}

	// Seed 44: roll, end turn, roll, end turn — then the 3rd roll wraps P1 from 22
	// onto Earth, paying the Mission Grant.
	const prefix: Script = ["roll", "endTurn", "roll", "endTurn"];
	await runScript(page, prefix);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("effect-earth-flyby")).toBeVisible();
	await expect(page.getByTestId("effect-earth-flyby")).toHaveText("+200 CR");
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});
	await dismissOnLandingDialogs(page);

	const expected = replay(44, 2, [...prefix, "roll"]);
	await expect(page.getByTestId("token-0")).toHaveAttribute(
		"data-space",
		String(expected.final.players[0].position),
	);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("starting a new game tears the enhanced backdrop down — no runaway canvas or errors", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await startGame(page, 44, 2);

	const toggle = page.getByTestId("graphics-toggle");
	if ((await toggle.getAttribute("aria-pressed")) !== "true") {
		await toggle.click();
	}
	await expect(page.getByTestId("starfield")).toBeVisible();

	await page.getByTestId("new-game-button").click();
	// Back at the setup screen — the canvas (and loop) is gone with the board.
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("starfield")).toHaveCount(0);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});
