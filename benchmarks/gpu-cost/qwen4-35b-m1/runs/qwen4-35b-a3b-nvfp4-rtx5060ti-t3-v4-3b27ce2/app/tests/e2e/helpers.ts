import { expect, type Page } from "@playwright/test";

/** Collects pageerror + console.error messages for zero-error assertions. */
export async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Opens the app with the deterministic test seam and launches a mission. */
export async function launchMission(page: Page, players = 2): Promise<void> {
	await page.goto("/?xspace-test=1");
	await expect(page.getByRole("heading", { name: /space monopoly/i })).toBeVisible();
	if (players !== 2) {
		await page.locator(`label[data-size="${players}"]`).click();
		await expect(page.locator(`label[data-size="${players}"] input`)).toBeChecked();
	}
	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expect(page.locator("main[data-phase]")).toBeVisible();
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow, "horizontal overflow on board screen").toBeLessThanOrEqual(1);
}

/** Queues deterministic dice faces (FIFO) through the test seam. */
export async function queueFaces(
	page: Page,
	faces: readonly (readonly [number, number])[],
): Promise<void> {
	await page.evaluate((queued) => {
		window.__xspaceTest?.queueDiceFaces(queued);
	}, faces);
}

/** Clicks ROLL DICE and waits for the choreography to settle. */
export async function rollAndSettle(page: Page): Promise<void> {
	await page.getByRole("button", { name: /roll dice/i }).click();
	await page.evaluate(() => window.__xspaceTest?.waitSettled());
	await expect(page.locator("main[data-phase]")).toHaveAttribute("data-phase", "idle", {
		timeout: 6000,
	});
}

/** Clicks END TURN. */
export async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: /end turn/i }).click();
}

/** Asserts a token's committed board position. */
export async function expectTokenAt(page: Page, playerId: string, space: number): Promise<void> {
	await expect(page.locator(`[data-player="${playerId}"]`)).toHaveAttribute(
		"data-space",
		String(space),
	);
}

export interface PlayerSnapshot {
	credits: number;
	position: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
}

/** Reads a player's committed engine state through the test seam. */
export async function readPlayer(page: Page, playerId: string): Promise<PlayerSnapshot | null> {
	return page.evaluate((id) => {
		const player = window.__xspaceTest?.getPlayer(id);
		if (!player) return null;
		return {
			credits: player.credits,
			position: player.position,
			inBlackHole: player.inBlackHole,
			blackHoleTurns: player.blackHoleTurns,
		};
	}, playerId);
}
