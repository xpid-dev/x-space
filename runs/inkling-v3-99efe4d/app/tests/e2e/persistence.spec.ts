import { expect, test } from "@playwright/test";
import { collectErrors, replay, runScript, startGame } from "./helpers";

/**
 * Milestone 4 — reload persistence.
 *
 * Covers: a match left in progress is saved after every transition, the
 * Resume prompt appears on reload, Resume restores the exact match (seed,
 * credits, round), "Start new game" bypasses the stale save, and corrupt
 * saves never crash the game.
 */

test("reload with a saved match prompts Resume and restores the match", async ({ page }) => {
	const errors = collectErrors(page);
	await startGame(page, 42, 2);
	await runScript(page, ["roll", "endTurn", "roll"]);

	const expected = replay(42, 2, ["roll", "endTurn", "roll"]).final;

	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible({ timeout: 10_000 });
	await page.getByTestId("resume-confirm-button").click();

	// Match restored: board visible, same seed badge, same credits/round.
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("seed-badge")).toHaveText("seed 42");
	await expect(page.getByTestId("hud-credits")).toHaveText(
		`${expected.players[expected.currentPlayerIndex].credits} CR`,
	);
	// Same active player as the engine replay.
	await expect(page.getByTestId("hud-player")).toHaveText(
		expected.players[expected.currentPlayerIndex].name,
	);
	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("Start new game bypasses the stale save", async ({ page }) => {
	const errors = collectErrors(page);
	await startGame(page, 42, 2);
	await runScript(page, ["roll"]);

	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible({ timeout: 10_000 });
	await page.getByTestId("resume-abandon-button").click();

	// Fresh setup screen — no resume prompt, no stale board.
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
	// Starting a match from setup gives a fresh (non-42) match.
	await page.getByTestId("count-option-2").click();
	await page.getByTestId("start-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	// The badge shows the new (crypto or URL) seed — never the stale save.
	// Asserting the exact string (not a substring) is required: a fresh crypto
	// seed may legitimately start with "42" (e.g. "seed 4234514396").
	const badge = (await page.getByTestId("seed-badge").textContent())?.trim();
	const match = badge?.match(/^seed (\d+)$/);
	expect(match, "badge carries a numeric seed").not.toBeNull();
	expect(Number(match?.[1]), "fresh badge must never be the stale seed 42").not.toBe(42);
	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("corrupt save is discarded and never blocks a fresh match", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/?seed=42");
	// Corrupt the save: valid JSON, invalid shape.
	await page.evaluate(() => {
		localStorage.setItem(
			"space-monopoly:game-save",
			JSON.stringify({ saveVersion: 1, garbage: true }),
		);
	});
	await page.reload();
	// No resume prompt — the stage never lingers on a corrupt save.
	await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
	// The key is cleared.
	await expect
		.poll(async () => page.evaluate(() => localStorage.getItem("space-monopoly:game-save")))
		.toBeNull();
	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("no save on first visit — setup renders without a resume prompt", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
});
