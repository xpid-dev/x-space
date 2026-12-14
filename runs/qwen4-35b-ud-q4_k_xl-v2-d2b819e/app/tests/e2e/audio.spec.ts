import { expect, test } from "@playwright/test";
import { endTurn, openSetup, roll, startGameSeam, trackErrors } from "./helpers";

/**
 * Milestone 4 — synthesized audio E2E: the persistent Mute/Unmute toggle,
 * its localStorage-backed preference, and zero-error playback of the
 * zero-asset Web Audio soundscape across real transitions (purchases, rent,
 * doubles). The sequence is fully deterministic — no card spaces involved.
 */

const MUTE_KEY = "xspace:muted";

function muteButton(page: import("@playwright/test").Page) {
	// Scope to the board topbar once the match is live; Setup also has one.
	return page.locator("header [data-action='mute']");
}

/** Four deterministic turns: buy, galaxy pass, buy, rent toll, buy. */
async function playTransitions(page: import("@playwright/test").Page): Promise<void> {
	await roll(page, 1, 1); // Nova → Venus (unowned)
	await page.locator('[data-dialog="buy"] [data-action="buy"]').click();
	await endTurn(page);

	await roll(page, 1, 2); // Vega → Andromeda Warp Gate (unowned)
	await page.locator('[data-dialog="buy"] [data-action="pass"]').click();
	await endTurn(page);

	await roll(page, 2, 2); // Nova → Phobos (unowned), doubles
	await page.locator('[data-dialog="buy"] [data-action="buy"]').click();
	await endTurn(page);

	await roll(page, 1, 2); // Vega → Phobos, now Nova's — rent toll, no prompt
	await endTurn(page);

	await roll(page, 1, 1); // Nova → Ceres (unowned)
	await page.locator('[data-dialog="buy"] [data-action="buy"]').click();
	await endTurn(page);
}

test("mute toggle flips state, persists across reloads, and never errors", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// Unmuted by default.
	const headerMute = muteButton(page);
	await expect(headerMute).toBeVisible();
	await expect(headerMute).toHaveAttribute("aria-pressed", "false");
	await expect(headerMute).toContainText("Sound");

	// Mute → preference persists to localStorage.
	await headerMute.click();
	await expect(headerMute).toHaveAttribute("aria-pressed", "true");
	await expect(headerMute).toContainText("Muted");
	await expect(page.evaluate((key) => localStorage.getItem(key), MUTE_KEY)).resolves.toBe("1");

	// Reload + resume → the preference survives the refresh.
	await page.reload();
	await page.locator('[data-action="resume"]').click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expect(muteButton(page)).toHaveAttribute("aria-pressed", "true");

	// Unmute again → back to audibility, storage updated.
	await muteButton(page).click();
	await expect(muteButton(page)).toHaveAttribute("aria-pressed", "false");
	await expect(page.evaluate((key) => localStorage.getItem(key), MUTE_KEY)).resolves.toBe("0");

	expect(errors).toEqual([]);
});

test("muted matches play cleanly with zero console or page errors", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// Mute first, then play several transitions — nothing may throw.
	await muteButton(page).click();
	await expect(muteButton(page)).toHaveAttribute("aria-pressed", "true");

	await playTransitions(page);

	expect(errors).toEqual([]);
});

test("unmuted playback through real transitions stays error-free (Web Audio unlock)", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2);

	// Audible by default: every transition synthesizes on the fly after the
	// first user gesture (the roll click unlocks the AudioContext).
	await playTransitions(page);

	expect(errors).toEqual([]);
});
