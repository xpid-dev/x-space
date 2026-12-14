import { expect, test } from "@playwright/test";
import { openSetup, roll, snapshotSeam, startGameSeam, trackErrors } from "./helpers";

/**
 * Milestone 4 — persistence E2E: auto-save after every transition, exact
 * restore on reload via the Resume prompt, and graceful handling of corrupt
 * or schema-incompatible saves.
 */

const SAVE_KEY = "xspace:save:v1";

test("reload mid-turn restores the exact game state through the Resume prompt", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 1234);

	// Take a real transition: roll onto Venus (unowned) — a Buy prompt opens.
	await roll(page, 1, 1);
	await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
	const before = await snapshotSeam(page);
	expect(before).not.toBeNull();

	// A save must exist the moment the transition settled.
	const stored = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	expect(stored).not.toBeNull();

	await page.reload();

	// The Setup screen offers Resume — with match context in the banner.
	const banner = page.locator("[data-resume-banner]");
	await expect(banner).toBeVisible();
	await expect(banner).toContainText("Turn 1");
	await expect(banner).toContainText("Nova");

	await page.locator('[data-action="resume"]').click();
	await expect(page.locator("[data-board]")).toBeVisible();

	// The restored state is byte-for-byte the pre-reload state.
	const after = await snapshotSeam(page);
	expect(after).toEqual(before);

	// The pending Buy prompt survived the reload too.
	await expect(page.locator('[data-dialog="buy"]')).toBeVisible();
	await expect(page.locator('[data-dialog="buy"]')).toContainText("Venus");

	expect(errors).toEqual([]);
});

test("corrupt save data is discarded gracefully on load", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// Simulate a corrupted payload (truncated JSON, wrong shape, etc.).
	await page.evaluate((key) => localStorage.setItem(key, '{"version":1,"state":{{{'), SAVE_KEY);

	await page.reload();

	// No crash, no Resume prompt — a clean Setup screen instead.
	await expect(page.getByRole("heading", { name: /space monopoly/i })).toBeVisible();
	await expect(page.locator("[data-resume-banner]")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("a save from an incompatible schema version is reset, not resumed", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// A future schema version must not be trusted by this build.
	await page.evaluate((key) => {
		localStorage.setItem(key, JSON.stringify({ version: 999, savedAt: 0, state: {} }));
	}, SAVE_KEY);

	await page.reload();

	await expect(page.locator("[data-resume-banner]")).toHaveCount(0);
	await expect(page.getByRole("button", { name: /launch mission/i })).toBeVisible();
	expect(errors).toEqual([]);
});

test("Start New Game from the banner discards the save and launches fresh", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);
	await roll(page, 1, 1);

	await page.reload();
	await expect(page.locator("[data-resume-banner]")).toBeVisible();

	await page.locator('[data-action="discard-save"]').click();
	await expect(page.locator("[data-resume-banner]")).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveCount(0);

	// The old match is gone from storage; launching starts a clean board.
	const stored = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	expect(stored).toBeNull();

	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	const fresh = await snapshotSeam(page);
	expect(fresh).not.toBeNull();
	expect((fresh as { turn: number }).turn).toBe(1);

	expect(errors).toEqual([]);
});
