import { expect, type Page } from "@playwright/test";
import type { GameState } from "../../src/lib/engine/types";

export type Dice = [number, number];

export async function startGame(page: Page, count: 2 | 3 | 4 = 2): Promise<void> {
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await page.locator(`[data-testid="player-count-${count}"]`).click();
	await page.locator('[data-testid="start-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
}

export async function queueDice(page: Page, rolls: Dice[]): Promise<void> {
	await page.evaluate((forced) => {
		const hook = (
			window as Window & {
				__xSpaceTest?: { forceDice(rolls: [number, number][]): void };
			}
		).__xSpaceTest;
		if (!hook) {
			throw new Error("Test hook window.__xSpaceTest is not installed");
		}
		hook.forceDice(forced);
	}, rolls);
}

export function token(page: Page, playerId: number) {
	return page.locator(`[data-player-id="${playerId}"]`);
}

export async function expectSettled(page: Page, playerId: number, space: number): Promise<void> {
	const ship = token(page, playerId);
	await expect(ship).toHaveAttribute("data-space", String(space));
	await expect(ship).toHaveAttribute("data-moving", "false");
}

export async function rollTo(
	page: Page,
	dice: Dice,
	playerId: number,
	expectedSpace: number,
): Promise<void> {
	await queueDice(page, [dice]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, playerId, expectedSpace);
}

export async function endTurnTo(page: Page, nextActivePlayer: number): Promise<void> {
	await page.locator('[data-testid="end-turn-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute(
		"data-active-player",
		String(nextActivePlayer),
	);
	await expect(page.locator('[data-testid="roll-button"]')).toBeEnabled();
}

export async function passPurchase(page: Page): Promise<void> {
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await page.locator('[data-testid="buy-pass"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toHaveCount(0);
	await expect
		.poll(async () => page.locator("[data-board]").getAttribute("data-phase"))
		.not.toBe("buy-decision");
	// Passing an unclaimed sector opens an Orbital Auction. Legacy flows that
	// only need the space to stay unclaimed drop every bidder in turn.
	const board = page.locator("[data-board]");
	const drop = page.locator('[data-testid="auction-drop"]');
	const bidder = page.locator('[data-testid="auction-bidder"]');
	for (let step = 0; step < 8; step += 1) {
		await expect
			.poll(async () => {
				const phase = await board.getAttribute("data-phase");
				if (phase !== "auction") return true;
				return drop.isEnabled();
			})
			.toBe(true);
		if ((await board.getAttribute("data-phase")) !== "auction") break;
		const before = await bidder.textContent();
		await drop.click();
		await expect
			.poll(async () => {
				if ((await board.getAttribute("data-phase")) !== "auction") return true;
				return (await bidder.textContent()) !== before;
			})
			.toBe(true);
	}
	await expect(page.locator('[data-testid="auction-dialog"]')).toHaveCount(0);
}

export async function finishUpgrade(page: Page): Promise<void> {
	await expect(page.locator('[data-testid="upgrade-dialog"]')).toBeVisible();
	await page.locator('[data-testid="upgrade-done"]').click();
	await expect(page.locator('[data-testid="upgrade-dialog"]')).toHaveCount(0);
}

export async function loadState(page: Page, state: GameState): Promise<void> {
	await page.evaluate((next) => {
		const hook = (
			window as Window & {
				__xSpaceTest?: { loadState(state: GameState): void };
			}
		).__xSpaceTest;
		if (!hook) {
			throw new Error("Test hook window.__xSpaceTest is not installed");
		}
		hook.loadState(next);
	}, state);
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
}

/**
 * Deterministic route for player 1 (id 0) from Earth to the Black Hole (14),
 * with player 2 (id 1) taking simple two-space turns to hand back the dice.
 */
export async function routeP1ToBlackHole(page: Page): Promise<void> {
	await rollTo(page, [3, 3], 0, 6);
	await passPurchase(page);
	await endTurnTo(page, 1);
	await rollTo(page, [1, 1], 1, 2);
	await passPurchase(page);
	await endTurnTo(page, 0);
	await rollTo(page, [2, 6], 0, 14);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await endTurnTo(page, 1);
	await rollTo(page, [1, 2], 1, 5);
	await passPurchase(page);
	await endTurnTo(page, 0);
}
