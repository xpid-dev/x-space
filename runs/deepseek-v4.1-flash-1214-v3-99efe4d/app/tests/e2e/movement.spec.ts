import { expect, type Page, test } from "@playwright/test";
import {
	endTurnTo,
	expectSettled,
	passPurchase,
	queueDice,
	rollTo,
	routeP1ToBlackHole,
	startGame,
	token,
} from "./helpers";

const errorsByPage = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	errorsByPage.set(page, errors);
});

test.afterEach(async ({ page }) => {
	expect(errorsByPage.get(page) ?? []).toEqual([]);
});

test("opens on Setup first and starts matches for 2, 3, and 4 players", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-screen="board"]')).toHaveCount(0);
	await expect(page.locator('[data-testid="start-game"]')).toBeVisible();

	for (const count of [2, 3, 4] as const) {
		await startGame(page, count);
		await expect(page.locator("[data-board]")).toHaveAttribute("data-player-count", String(count));
		await expect(page.locator(".ship-token")).toHaveCount(count);
		for (let id = 0; id < count; id += 1) {
			await expectSettled(page, id, 0);
		}
		await page.locator('[data-testid="new-game-button"]').click();
		await expect(page.locator('[data-screen="setup"]')).toBeVisible();
		await expect(page.locator('[data-screen="board"]')).toHaveCount(0);
	}
});

test("animates ship movement, wraps 26 → 2, pays Earth grant, and rotates turns", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);

	await queueDice(page, [[4, 6]]);
	await page.locator('[data-testid="roll-button"]').click();
	const p1 = token(page, 0);
	await expect(p1).toHaveAttribute("data-moving", "true");
	await expect(p1).toHaveAttribute("data-space", "10");
	await expect(p1).toHaveAttribute("data-moving", "false");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await expect(page.locator('[data-testid="roll-button"]')).toBeDisabled();
	await passPurchase(page);
	await endTurnTo(page, 1);

	await rollTo(page, [1, 1], 1, 2);
	await passPurchase(page);
	await endTurnTo(page, 0);
	await rollTo(page, [3, 3], 0, 16);
	await passPurchase(page);
	await endTurnTo(page, 1);
	await rollTo(page, [1, 2], 1, 5);
	await passPurchase(page);
	await endTurnTo(page, 0);
	await rollTo(page, [4, 6], 0, 26);
	await passPurchase(page);
	await endTurnTo(page, 1);
	await rollTo(page, [1, 2], 1, 8);
	await passPurchase(page);
	await endTurnTo(page, 0);

	await rollTo(page, [1, 3], 0, 2);
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,700 CR");
	await passPurchase(page);
	await endTurnTo(page, 1);
});

test("warps through both Wormholes, grants Earth on Beta, and never chains", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 2);

	await queueDice(page, [[3, 4]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(token(page, 0)).toHaveAttribute("data-moving", "true");
	await expectSettled(page, 0, 21);
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await endTurnTo(page, 1);

	await rollTo(page, [4, 6], 1, 10);
	await passPurchase(page);
	await endTurnTo(page, 0);
	await rollTo(page, [1, 1], 0, 23);
	await passPurchase(page);
	await endTurnTo(page, 1);

	await rollTo(page, [5, 6], 1, 7);
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,700 CR");
	await expectSettled(page, 0, 23);
	await endTurnTo(page, 0);
});

test("Black Hole traps, allows stay, then frees on doubles without fuel loss", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 2);
	await routeP1ToBlackHole(page);

	await queueDice(page, [[1, 2]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "black-hole-choice");
	await expect(page.locator('[data-testid="black-hole-choice"]')).toBeVisible();
	await expectSettled(page, 0, 14);
	await expect(page.locator('[data-testid="roll-button"]')).toBeDisabled();
	await expect(page.locator('[data-testid="end-turn-button"]')).toBeDisabled();
	await expect(page.locator('[data-testid="pay-fuel-button"]')).toBeEnabled();
	await expect(page.locator('[data-testid="stay-button"]')).toBeEnabled();
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");

	await page.locator('[data-testid="stay-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expectSettled(page, 0, 14);
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await endTurnTo(page, 1);

	await rollTo(page, [1, 2], 1, 8);
	await passPurchase(page);
	await endTurnTo(page, 0);

	await queueDice(page, [[5, 5]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(token(page, 0)).toHaveAttribute("data-moving", "true");
	await expectSettled(page, 0, 24);
	await passPurchase(page);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await endTurnTo(page, 1);
});

test("Black Hole paid escape deducts fuel and resolves warp + Earth grant", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 2);
	await routeP1ToBlackHole(page);

	await queueDice(page, [[3, 4]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "black-hole-choice");
	await expect(page.locator('[data-testid="pay-fuel-button"]')).toBeEnabled();
	await page.locator('[data-testid="pay-fuel-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expectSettled(page, 0, 7);
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,650 CR");
	await endTurnTo(page, 1);
});

test("prefers-reduced-motion settles movement instantly without animations", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await startGame(page, 2);
	await queueDice(page, [[5, 5]]);
	await page.locator('[data-testid="roll-button"]').click();

	await expect
		.poll(() =>
			page.evaluate(() => {
				const el = document.querySelector<HTMLElement>('[data-player-id="0"]');
				return {
					space: el?.dataset.space ?? null,
					moving: el?.dataset.moving ?? null,
					animations: el?.getAnimations().length ?? -1,
				};
			}),
		)
		.toEqual({ space: "10", moving: "false", animations: 0 });
	await expectSettled(page, 0, 10);
});
