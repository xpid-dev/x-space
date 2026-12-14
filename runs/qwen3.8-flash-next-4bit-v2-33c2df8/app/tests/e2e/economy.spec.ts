/**
 * Milestone-2 E2E economy coverage (runs against the built static SPA via
 * `vite preview`). State setup and dice both flow through the `?e2e=1`
 * `window.__SM` seam — forced dice only, no timing races and never a
 * monkey-patched `Math.random` (docs/ENGINEERING.md §4).
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	interface Window {
		__SM?: TestApi;
	}
}

/** Tracks console/page errors for the whole test (the acceptance bar is zero). */
function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

/** Waits until `token-p<index>` SETTLED at `space`: settled data-space AND no running animations. */
async function settleToken(page: Page, playerIndex: number, space: number): Promise<void> {
	await page.waitForFunction(
		([index, destination]) => {
			const token = document.querySelector<HTMLElement>(`[data-testid="token-p${index}"]`);
			if (!token) return false;
			return token.dataset.space === String(destination) && token.getAnimations().length === 0;
		},
		[playerIndex, space] as [number, number],
	);
}

/** Boots the built app under the seam and starts a match immediately. */
async function seedMatch(page: Page, players = 2): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate((count) => window.__SM?.start(count), players);
	await expect(page.getByTestId("board-screen")).toBeVisible();
}

/**
 * Drives one ship along the bottom edge onto Mars (space 5): teleport to
 * space 2 (Andromeda), then a forced [1, 2] roll. `who` must be the ACTIVE
 * crew when this runs (turn rotation happens in the test body).
 */
async function flyOntoMars(page: Page, who = 0): Promise<void> {
	await page.evaluate((index) => window.__SM?.place(index, 2), who);
	await settleToken(page, who, 2);
	await page.evaluate(() => window.__SM?.roll([1, 2]));
	await settleToken(page, who, 5);
}

/** Hands the turn over, first clearing any action dialog still on screen. */
async function endTurn(page: Page): Promise<void> {
	const dialog = page.getByTestId("action-dialog");
	if (await dialog.isVisible()) {
		// Movement fixtures never answer economy prompts with money. The panel may
		// already be mid-outro (answered by the test body) — swallow that case.
		await page
			.getByTestId("dialog-pass")
			.click({ timeout: 3_000 })
			.catch(() => {});
	}
	// Let a dismissing panel finish its outro before handing over.
	await expect(dialog).toBeHidden();
	await page.getByTestId("end-turn").click();
}

test("landing on an unclaimed planet pauses for a Buy/Pass decision, and buying annexes it", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);

	// p0 lands on unclaimed Mars — the game must stop for the purchase prompt.
	await flyOntoMars(page);
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await expect(page.getByTestId("action-dialog")).toContainText("Claim Mars");
	await expect(page.getByTestId("dialog-buy")).toContainText("Buy — 80 ₡");
	await expect(page.getByTestId("awaiting-hint")).toBeVisible(); // End Turn waits for the answer

	await page.getByTestId("dialog-buy").click();
	await expect(page.getByTestId("action-dialog")).toBeHidden();

	// The deed now belongs to p0: owner pip on the tile and the money trail.
	await expect(page.locator('[data-testid="tile"][data-space="5"]')).toHaveAttribute(
		"data-owner",
		"p0",
	);
	await expect(page.getByTestId("hud-credits")).toHaveAttribute("data-credits", "1420");
	await expect(page.getByTestId("command-hud")).toContainText("annexes Mars for 80 ₡");
	expect(errors).toEqual([]);
});

test("Pass keeps the deed on the open market — and the next crew can still buy it", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);

	await flyOntoMars(page); // p0 sees the prompt… and passes
	await expect(page.getByTestId("dialog-pass")).toBeVisible();
	await page.getByTestId("dialog-pass").click();
	await endTurn(page);
	// p1 arrives on the same open deed: the market never closed (no auction).
	await flyOntoMars(page, 1);
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await expect(page.getByTestId("dialog-buy")).toBeVisible();
	await page.getByTestId("dialog-buy").click();
	await expect(page.locator('[data-testid="tile"][data-space="5"]')).toHaveAttribute(
		"data-owner",
		"p1",
	);
	expect(errors).toEqual([]);
});

test("parking on an enemy deed auto-pays base rent and streams it through the log", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);
	await page.evaluate(() => {
		window.__SM?.estate(1, 5, 0, false); // p1 claims Mars before p0 can — the deed stays bare
	});

	await flyOntoMars(page); // p0 parks on enemy Mars — no dialog, rent just flows
	await expect(page.getByTestId("action-dialog")).toBeHidden();
	// Mars base tier (10 ₡, no pair bonus on a lone deed): the transfer really happened.
	await expect(page.getByTestId("hud-credits")).toHaveAttribute("data-credits", "1490");
	await expect(page.getByTestId("command-hud")).toContainText("pays 10 ₡ rent to");
	expect(errors).toEqual([]);
});

test("parking on your own estate offers the on-landing upgrade — and built towers charge tower rent", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);
	await page.evaluate(() => {
		window.__SM?.estate(0, 5, 1, false); // p0 already holds Mars with one Outpost
	});

	// p0's own towered Mars — the on-landing bonus may be banked into a tower…
	await flyOntoMars(page);
	await expect(page.getByTestId("action-dialog")).toContainText("Develop Mars");
	await expect(page.getByTestId("dialog-build")).toContainText("Build Outpost II");
	await page.getByTestId("dialog-build").click();
	await expect(page.getByTestId("action-dialog")).toBeHidden();
	// 1500 ₡ − 40 ₡ Outpost II (½ × deed price).
	await expect(page.getByTestId("hud-credits")).toHaveAttribute("data-credits", "1460");

	await endTurn(page);

	// …p1 parks on the two-tier deed and pays Outpost II rent (rentTiers[2] of a
	// lone pair — no System Bonus because p0 never took Phobos), no prompt.
	await expect(page.getByTestId("action-dialog")).toBeHidden();
	await flyOntoMars(page, 1);
	await expect(page.getByTestId("action-dialog")).toBeHidden();
	// 1500 ₡ − 132 ₡ rent (Outpost II tier on a lone deed).
	await expect(page.getByTestId("hud-credits")).toHaveAttribute("data-credits", "1368");
	await expect(page.getByTestId("command-hud")).toContainText("pays 132 ₡ rent to");
	expect(errors).toEqual([]);
});

test("an insolvent crew may surrender: bankruptcy eliminates them and crowns the last crew standing", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);
	await page.evaluate(() => {
		window.__SM?.estate(1, 5, 2, false); // p1 owns twin-towered Mars
		window.__SM?.credit(0, 30); // p0 is flat broke
	});

	await flyOntoMars(page); // 132 ₡ rent owed > 30 ₡ in the wallet → liquidation prompt
	await expect(page.getByTestId("action-dialog")).toContainText("Insolvent");
	await expect(page.getByTestId("dialog-pay")).toBeDisabled(); // 30 ₡ cannot cover 132 ₡
	await page.getByTestId("dialog-bust").click();

	// p0 strikes its colours — p1 is last crew standing, so the Victory modal opens.
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("victory-standings")).toContainText("ELIMINATED");

	// New Match abandons the decided game and reopens Setup.
	await page.getByTestId("new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	expect(errors).toEqual([]);
});
