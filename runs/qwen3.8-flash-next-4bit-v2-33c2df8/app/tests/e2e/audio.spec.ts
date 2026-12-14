/**
 * Milestone-4 E2E: synthesized audio (docs/5-milestone-polish.md §4) — the
 * synthesized cues run inside a real browser: the acceptance bar is zero
 * console/page errors with the Web Audio bridges wired (dice clicks, movement
 * and money deltas drive the synth, which must degrade to silence, never to an
 * exception). Plus the Mute toggle contract: pressed-state, localStorage
 * persistence across a reload, and presence wherever the HUD carries it.
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	interface Window {
		__SM?: TestApi;
	}
}

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

/** Wait until every ship token is parked with no running animations (settled state). */
async function settleTokens(page: Page): Promise<void> {
	await page.waitForFunction(
		() => {
			const tokens = document.querySelectorAll<HTMLElement>('[data-testid^="token-p"]');
			return tokens.length > 0 && Array.from(tokens).every((t) => t.getAnimations().length === 0);
		},
		{ timeout: 10_000 },
	);
}

/** Answer whatever action dialog may be up (purchase/card/build prompts). */
async function clearPrompts(page: Page): Promise<void> {
	for (const id of ["dialog-continue", "dialog-pass", "dialog-skip"]) {
		await page
			.getByTestId(id)
			.click({ timeout: 1_500 })
			.catch(() => {});
	}
}

test("the mute toggle flips, persists through a reload, and never breaks the page", async ({
	page,
}) => {
	const errors = collectErrors(page);

	await page.goto("/");
	const mute = page.getByTestId("mute-toggle");
	await expect(mute).toBeVisible();
	await expect(mute).toHaveAttribute("aria-pressed", "false");

	await mute.click(); // mute ON — the choice must land in localStorage…
	await expect(mute).toHaveAttribute("aria-pressed", "true");
	expect(await page.evaluate(() => localStorage.getItem("space-monopoly.muted"))).toBe("1");

	await page.reload(); // …and be remembered by the next page load (fresh module state).
	const reloaded = page.getByTestId("mute-toggle");
	await expect(reloaded).toHaveAttribute("aria-pressed", "true");

	await reloaded.click(); // and back to audible — "0"/"1" are the storage encoding
	await expect(reloaded).toHaveAttribute("aria-pressed", "false");
	expect(await page.evaluate(() => localStorage.getItem("space-monopoly.muted"))).toBe("0");
	expect(errors).toEqual([]);
});

test("the whole audio bridge stays exception-free: dice, movement and money cues through the synth", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// Seeded seam: forced dice replay the same journeys every run.
	await page.goto("/?e2e=1&seed=7");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate(() => window.__SM?.start(2));
	await expect(page.getByTestId("board-screen")).toBeVisible();

	// The HUD header carries its own mute control (aria-pressed contract, board screen).
	const hudMute = page.getByTestId("mute-toggle");
	await expect(hudMute.first()).toBeVisible();
	await hudMute.first().click();
	await expect(hudMute.first()).toHaveAttribute("aria-pressed", "true");

	// p0's jump [3,3]: step blips, then the landing economy (Phobis deed prompt).
	await page.evaluate(() => window.__SM?.roll([3, 3]));
	await settleTokens(page);
	await clearPrompts(page);
	await page.evaluate(() => window.__SM?.endTurn());

	// p1's jump [4,2] from Earth hands the counter back with fresh rent/money bridges hot.
	await page.evaluate(() => window.__SM?.roll([4, 2]));
	await settleTokens(page);
	await clearPrompts(page);

	// Unmute through the HUD control and let one more transition run unmuted.
	await hudMute.first().click();
	await expect(hudMute.first()).toHaveAttribute("aria-pressed", "false");
	await page.evaluate(() => window.__SM?.endTurn());
	await page.evaluate(() => window.__SM?.roll([5, 2]));
	await settleTokens(page);
	await clearPrompts(page);

	expect(errors).toEqual([]);
});
