import { expect, test } from "@playwright/test";
import { collectErrors, replay, runScript, type Script, startGame } from "./helpers";

/**
 * Movement POC: movement, wrap-around, both wormholes, and the Black Hole.
 *
 * The tests replay the pure engine with the same seed they install in the
 * app, so expected positions/credits come from the single source of truth —
 * never from DOM dice or element inspection.
 */

test("setup screen transitions to the board; first roll warps through Wormhole Alpha", async ({
	page,
}) => {
	const errors = collectErrors(page);
	const script: Script = ["roll"];
	const expected = replay(44, 2, script);

	await startGame(page, 44, 2);

	// All tokens start on Earth (space 0).
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-space", "0");
	await expect(page.getByTestId("token-1")).toHaveAttribute("data-space", "0");

	await runScript(page, script);

	// The active player (P1) warps 7 → 21 — assert the settled destination.
	await expect(page.getByTestId("token-0")).toHaveAttribute(
		"data-space",
		String(expected.final.players[0].position),
	);
	await expect(page.getByTestId("hud-player")).toHaveText("Player 1");
	await expect(page.getByTestId("hud-credits")).toContainText(
		String(expected.final.players[0].credits),
	);
	await expect(page.getByTestId("hud-log")).toContainText("warped");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("wrap-around: paths crossing Earth pay +200 Mission Grant", async ({ page }) => {
	const errors = collectErrors(page);
	const script: Script = ["roll", "endTurn", "roll", "endTurn", "roll"];
	const expected = replay(44, 2, script);

	await startGame(page, 44, 2);
	await runScript(page, script);

	// Seed 44, final roll: P1 wraps from 22 → 0, landing exactly on Earth.
	expect(expected.final.players[0].position).toBe(0);
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-space", "0");
	await expect(page.getByTestId("hud-credits")).toContainText(
		String(expected.final.players[0].credits),
	);
	await expect(page.getByTestId("hud-credits")).toContainText("1200");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("Wormhole Beta warp (21 → 7) crosses Earth and pays +200", async ({ page }) => {
	const errors = collectErrors(page);
	const script: Script = [
		"roll",
		"endTurn",
		"roll",
		"endTurn",
		"roll",
		"endTurn",
		"roll",
		"endTurn",
		"roll",
	];
	const expected = replay(53, 2, script);

	await startGame(page, 53, 2);
	await runScript(page, script);

	// Seed 53 final roll (P1, roll 5): lands on 21 → warps to 7, crossing Earth.
	// T3 drew Subspace Transmission → Shipment Bonus (+40 CR), so final credits are 1240.
	expect(expected.final.players[0].position).toBe(7);
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-space", "7");
	await expect(page.getByTestId("hud-credits")).toContainText("1240");
	// P2 (never warped past 7 in this seed) is at 27.
	await expect(page.getByTestId("token-1")).toHaveAttribute("data-space", "27");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("Black Hole: trapping, trapped chip, explicit fuel escape", async ({ page }) => {
	const errors = collectErrors(page);
	const script: Script = ["roll", "endTurn", "roll", "endTurn", "roll"];
	const expected = replay(3, 2, script);

	await startGame(page, 3, 2);
	await runScript(page, script);

	// Seed 3 final roll (P1): lands on 14 → trapped.
	expect(expected.final.players[0].inBlackHole).toBe(true);
	expect(expected.final.players[0].position).toBe(14);
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-space", "14");
	await expect(page.getByTestId("trapped-chip")).toBeVisible();

	// Pay fuel explicitly — the trapped player is freed without moving.
	await page.getByTestId("fuel-button").click();
	await expect(page.getByTestId("trapped-chip")).toBeHidden();
	await expect(page.getByTestId("hud-credits")).toContainText(String(850));
	await expect(page.getByTestId("token-0")).toHaveAttribute("data-space", "14");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("Black Hole: trapped player escapes on doubles and moves", async ({ page }) => {
	const errors = collectErrors(page);
	const script: Script = [
		"roll",
		"endTurn",
		"roll",
		"endTurn",
		"roll",
		"endTurn",
		"roll",
		"endTurn",
		"roll",
		"endTurn",
		"roll",
	];
	const expected = replay(5, 2, script);

	await startGame(page, 5, 2);
	await runScript(page, script);

	// Seed 5 final roll (P2): doubles from 14 → freed and moves to 24.
	expect(expected.final.players[1].inBlackHole).toBe(false);
	expect(expected.final.players[1].position).toBe(24);
	expect(expected.final.players[1].blackHoleTurns).toBe(0);
	await expect(page.getByTestId("token-1")).toHaveAttribute("data-space", "24");
	await expect(page.getByTestId("hud-player")).toHaveText("Player 2");
	await expect(page.getByTestId("trapped-chip")).toBeHidden();

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("no horizontal overflow and zero console/page errors across the board", async ({ page }) => {
	const errors = collectErrors(page);
	await startGame(page, 2, 2);

	const metrics = await page.evaluate(() => ({
		scrollWidth: document.documentElement.scrollWidth,
		innerWidth: window.innerWidth,
	}));
	expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 2);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});
