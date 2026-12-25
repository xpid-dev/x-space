import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type { GameState, Ownership, Player } from "../../src/lib/engine/types";
import { expectSettled, loadState, queueDice } from "./helpers";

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

function own(ownerId: number, level: Ownership["level"] = 0): Ownership {
	return { ownerId, level, mortgaged: false };
}

function trappedScenario(options: {
	playerCount?: 2 | 3;
	credits?: number;
	phase?: GameState["phase"];
	blackHoleTurns?: number;
	ownership?: Record<number, Ownership>;
}): GameState {
	const base = createGame(options.playerCount ?? 2);
	const trapped: Partial<Player> = {
		position: 14,
		inBlackHole: true,
		blackHoleTurns: options.blackHoleTurns ?? 0,
		credits: options.credits ?? 20,
	};
	return {
		...base,
		phase: options.phase ?? "awaiting-roll",
		lastRoll: options.phase === "black-hole-choice" ? [1, 2] : null,
		pendingRoll: options.phase === "black-hole-choice" ? [1, 2] : null,
		ownership: base.ownership.map((entry, index) => options.ownership?.[index] ?? entry),
		players: base.players.map((player, index) =>
			index === 0 ? { ...player, ...trapped } : player,
		),
	};
}

async function openScenario(page: Page, state: GameState): Promise<void> {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await loadState(page, state);
}

test("unaffordable Black Hole fuel fee enters liquidation and settles via asset sales", async ({
	page,
}) => {
	await openScenario(
		page,
		trappedScenario({
			phase: "black-hole-choice",
			credits: 20,
			blackHoleTurns: 1,
			ownership: { 2: own(0, 3) },
		}),
	);

	const payButton = page.locator('[data-testid="pay-fuel-button"]');
	await expect(payButton).toBeEnabled();
	await expect(page.locator('[data-testid="hud"]')).toContainText("Insufficient fuel");
	await payButton.click();

	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "liquidation");
	await expect(page.locator('[data-testid="liquidation-dialog"]')).toBeVisible();
	await expect(page.locator('[data-testid="liquidation-debt"]')).toContainText("50 CR");
	await expect(page.locator('[data-testid="liquidation-credits"]')).toContainText("20 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("cannot cover 50 CR");
	await expect(page.locator('[data-testid="activity-log"]')).not.toContainText("burns 50 CR");

	await page.locator('[data-testid="sell-upgrade-2"]').click();
	await expect(page.locator('[data-testid="liquidation-dialog"]')).toBeVisible();
	await expect(page.locator('[data-testid="liquidation-credits"]')).toContainText("35 CR");

	await page.locator('[data-testid="sell-upgrade-2"]').click();
	await expect(page.locator('[data-testid="liquidation-dialog"]')).toHaveCount(0);
	// The resumed launch lands on unowned Sombrero, opening an Orbital Auction.
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "auction");
	await expect(page.locator('[data-testid="auction-dialog"]')).toBeVisible();
	await page.locator('[data-testid="auction-drop"]').click();
	await expect(page.locator('[data-testid="auction-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expectSettled(page, 0, 17);
	await expect(page.locator('[data-testid="hud"]')).toContainText("0 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText(
		"clears the 50 CR fuel fee",
	);
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-upgrade-level", "1");
});

test("unaffordable third-turn auto-fuel fee enters liquidation and bankruptcy skips the debtor", async ({
	page,
}) => {
	await openScenario(
		page,
		trappedScenario({
			playerCount: 3,
			credits: 10,
			blackHoleTurns: 2,
			ownership: { 2: own(0, 2) },
		}),
	);

	await queueDice(page, [[1, 2]]);
	await page.locator('[data-testid="roll-button"]').click();

	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "liquidation");
	await expect(page.locator('[data-testid="liquidation-dialog"]')).toBeVisible();
	await expect(page.locator('[data-testid="liquidation-debt"]')).toContainText("50 CR");
	await expect(page.locator('[data-testid="liquidation-credits"]')).toContainText("10 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("auto-launch fee due");
	await expectSettled(page, 0, 14);

	await page.locator('[data-testid="declare-bankruptcy"]').click();

	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	await expect(page.locator('[data-roster-player="0"]')).toHaveAttribute("data-bankrupt", "true");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("OUT");
	expect(await page.locator('[data-tile-index="2"]').getAttribute("data-owner")).toBeNull();
	await expect(page.locator('[data-testid="victory-modal"]')).toHaveCount(0);
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("declared bankruptcy");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText(
		"transferred to the bank",
	);
});
