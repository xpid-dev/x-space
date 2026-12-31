import { expect, type Page } from "@playwright/test";

/**
 * Shared E2E seams. Deterministic dice come from the `?rolls=a,b|c,d` URL
 * seam (never monkey-patched Math.random); settled state is asserted with
 * web-first retrying expectations — no blind sleeps.
 *
 * Race-free settle wait: after clicking ROLL DICE the CTA swaps to END TURN
 * (disabled while choreography plays, enabled once settled). That final state
 * is unreachable before the click is processed, so `toBeEnabled()` can never
 * pass on a stale pre-roll DOM.
 */
export function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Setup screen → launch a match with `seats` commanders (2–4).
 *  `url` carries the `?rolls=` / `?seed=` seams — never navigate away from it. */
export async function launchGame(page: Page, seats = 2, url = "/"): Promise<void> {
	await page.goto(url);
	await expect(page.locator("[data-setup-screen]")).toBeVisible();
	if (seats !== 2) {
		await page.locator(`[data-seat="${seats - 1}"]`).click();
	}
	await page.locator('[data-action="launch"]').click();
	await expect(page.locator("[data-board-screen]")).toBeVisible();
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
}

/** Roll for the active player and wait until the turn has fully settled. */
export async function rollAndSettle(page: Page): Promise<void> {
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-action="end-turn"]')).toBeEnabled();
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
}

export async function endTurn(page: Page): Promise<void> {
	await page.locator('[data-action="end-turn"]').click();
	// The CTA swaps back to ROLL DICE for the next commander.
	await expect(page.locator('[data-action="roll"]')).toBeEnabled();
}

export function token(page: Page, playerId: number) {
	return page.locator(`[data-player="${playerId}"]`);
}

export async function expectTokenAt(page: Page, playerId: number, space: number): Promise<void> {
	await expect(token(page, playerId)).toHaveAttribute("data-space", String(space));
	await expect(token(page, playerId)).toHaveAttribute("data-settled", "true");
}
