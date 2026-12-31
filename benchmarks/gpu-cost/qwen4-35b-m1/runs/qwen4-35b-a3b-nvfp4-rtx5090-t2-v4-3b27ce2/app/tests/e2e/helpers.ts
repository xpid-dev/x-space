import { expect, type Page } from "@playwright/test";
import type { GameState } from "../../src/lib/engine/types";

/** Narrow mirror of the app's test seam (installed only with `?seed=`). */
interface XSpaceSeam {
	getState(): GameState | null;
	forceDice(d1: number, d2: number): void;
}

type SeamWindow = Window & { __xspace?: XSpaceSeam };

/** Attach console/pageerror tracking; returns the shared error sink. */
export function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Open the app with a deterministic seed, complete Setup, and land on the board. */
export async function launchMatch(page: Page, players = 2, seed = 7): Promise<void> {
	await page.goto(`/?seed=${seed}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`players-${players}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("command-deck")).toBeVisible();
}

/** Wait until the choreography queue has settled (web-first, no blind sleeps). */
export async function settled(page: Page): Promise<void> {
	await expect(page.locator(".board-frame")).toHaveAttribute("data-busy", "false");
}

export async function forceDice(page: Page, d1: number, d2: number): Promise<void> {
	await page.evaluate(
		({ a, b }) => {
			const seam = (window as SeamWindow).__xspace;
			if (!seam) throw new Error("test seam missing — navigate with ?seed=");
			seam.forceDice(a, b);
		},
		{ a: d1, b: d2 },
	);
}

export async function gameState(page: Page): Promise<GameState | null> {
	return page.evaluate(() => (window as SeamWindow).__xspace?.getState() ?? null);
}

export async function activeState(page: Page) {
	const state = await gameState(page);
	if (!state) throw new Error("no game state");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("no active player");
	return { state, player };
}

/** Roll for the active player and wait for the turn to settle. */
export async function rollAndSettle(page: Page): Promise<void> {
	await page.getByTestId("roll-dice").click();
	await settled(page);
}

/** End the active turn. */
export async function endTurn(page: Page): Promise<void> {
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
}

/** Settled visual ring index of a player token. */
export async function tokenSpace(page: Page, playerId: string): Promise<number> {
	const token = page.locator(`[data-player-id="${playerId}"]`);
	await expect(token).toBeVisible();
	const raw = await token.getAttribute("data-space");
	expect(raw).not.toBeNull();
	return Number(raw);
}
