import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import { createSeededRng } from "../../src/lib/engine/rng";
import { emptyTradeOffer } from "../../src/lib/engine/trade";
import type { GameState, Ownership, PlayerSetup } from "../../src/lib/engine/types";
import { loadState, queueDice, startGame } from "./helpers";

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

function own(ownerId: number, level: Ownership["level"] = 0, mortgaged = false): Ownership {
	return { ownerId, level, mortgaged };
}

function scenario(options: {
	seats?: PlayerSetup[];
	ownership?: Record<number, Ownership>;
	players?: Partial<GameState["players"][number]>[];
	currentPlayerIndex?: number;
	phase?: GameState["phase"];
}): GameState {
	const base = createGame((options.seats?.length ?? 2) as 2 | 3 | 4, {
		players: options.seats,
		rng: createSeededRng(17),
	});
	return {
		...base,
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		phase: options.phase ?? base.phase,
		ownership: base.ownership.map((entry, index) => options.ownership?.[index] ?? entry),
		players: base.players.map((player, index) => ({
			...player,
			...(options.players?.[index] ?? {}),
		})),
	};
}

const HUMAN_SEATS: PlayerSetup[] = [
	{ name: "Commander 1", color: "sky", icon: "rocket", controller: "human", aiProfile: null },
	{ name: "Commander 2", color: "rose", icon: "star", controller: "human", aiProfile: null },
];

const AI_SEATS: PlayerSetup[] = [
	{ name: "Commander 1", color: "sky", icon: "rocket", controller: "human", aiProfile: null },
	{
		name: "AI Pilot",
		color: "emerald",
		icon: "satellite",
		controller: "ai",
		aiProfile: "conservative",
	},
];

async function openScenario(page: Page, state: GameState): Promise<void> {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await loadState(page, state);
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(1);
}

async function expectDialogFitsViewport(page: Page, testId: string): Promise<void> {
	const metrics = await page.evaluate((id) => {
		const dialog = document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
		if (!dialog) return null;
		const rect = dialog.getBoundingClientRect();
		const buttons = Array.from(dialog.querySelectorAll("button")).map((button) => {
			const box = button.getBoundingClientRect();
			return { label: (button.textContent ?? "").trim(), width: box.width, height: box.height };
		});
		return {
			left: rect.left,
			top: rect.top,
			right: rect.right,
			bottom: rect.bottom,
			innerWidth: window.innerWidth,
			innerHeight: window.innerHeight,
			buttons,
		};
	}, testId);
	expect(metrics).not.toBeNull();
	if (!metrics) return;
	expect(metrics.left).toBeGreaterThanOrEqual(-1);
	expect(metrics.top).toBeGreaterThanOrEqual(-1);
	expect(metrics.right).toBeLessThanOrEqual(metrics.innerWidth + 1);
	expect(metrics.bottom).toBeLessThanOrEqual(metrics.innerHeight + 1);
	expect(metrics.buttons.length).toBeGreaterThan(0);
	for (const button of metrics.buttons) {
		expect(button.width, `width of ${button.label}`).toBeGreaterThanOrEqual(44);
		expect(button.height, `height of ${button.label}`).toBeGreaterThanOrEqual(44);
	}
}

test("passing opens a responsive Orbital Auction and custom/quick bids resolve atomically", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 3);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await page.locator('[data-testid="buy-pass"]').click();

	const auction = page.locator('[data-testid="auction-dialog"]');
	await expect(auction).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "auction");
	await expect(auction).toHaveAttribute("data-ai-locked", "false");
	await expect(auction).toContainText("Orbital Auction // Venus");
	await expect(page.locator('[data-testid="auction-current-bid"]')).toHaveText("No bid");
	await expect(page.locator('[data-testid="auction-bidder"]')).toContainText("Commander 2");
	await expectDialogFitsViewport(page, "auction-dialog");
	await expectNoHorizontalOverflow(page);

	// Custom integer bid: P2 bids 8 CR -> P3 is next (minimum 11 CR).
	await page.locator('[data-testid="auction-bid-input"]').fill("8");
	await expect(page.locator('[data-testid="auction-bid-custom"]')).toBeEnabled();
	await page.locator('[data-testid="auction-bid-custom"]').click();
	await expect(page.locator('[data-testid="auction-current-bid"]')).toHaveText("8 CR");
	await expect(page.locator('[data-testid="auction-bidder"]')).toContainText("Commander 3");

	// Quick raise jumps two increments (14 CR) and returns the turn to P2.
	await page.locator('[data-testid="auction-bid-increment"]').click();
	await expect(page.locator('[data-testid="auction-current-bid"]')).toHaveText("14 CR");
	await expect(page.locator('[data-testid="auction-bidder"]')).toContainText("Commander 2");
	await page.locator('[data-testid="auction-drop"]').click();

	await expect(auction).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	const venus = page.locator('[data-tile-index="2"]');
	await expect(venus).toHaveAttribute("data-owner", "2");
	await expect(venus).toHaveAttribute("data-upgrade-level", "0");
	await expect(page.locator('[data-roster-player="2"]')).toContainText("1486");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1500");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText(
		"wins the Orbital Auction for Venus at 14 CR",
	);
	await expectNoHorizontalOverflow(page);
});

test("all-pass Orbital Auction safely leaves the sector unclaimed", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 3);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await page.locator('[data-testid="buy-pass"]').click();
	await expect(page.locator('[data-testid="auction-dialog"]')).toBeVisible();
	await page.locator('[data-testid="auction-drop"]').click();
	await expect(page.locator('[data-testid="auction-bidder"]')).toContainText("Commander 3");
	await page.locator('[data-testid="auction-drop"]').click();

	await expect(page.locator('[data-testid="auction-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	expect(await page.locator('[data-tile-index="2"]').getAttribute("data-owner")).toBeNull();
	await expect(page.locator('[data-testid="activity-log"]')).toContainText(
		"No bids — Venus remains unclaimed.",
	);
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1500");
	await expect(page.locator('[data-roster-player="2"]')).toContainText("1500");
});

test("human trade proposal, review, accept, and decline settle atomically", async ({ page }) => {
	await openScenario(
		page,
		scenario({
			seats: HUMAN_SEATS,
			ownership: { 1: own(0), 3: own(1), 5: own(0, 1), 6: own(1, 1) },
		}),
	);
	const tradeButton = page.locator('[data-testid="trade-button"]');
	await expect(tradeButton).toBeVisible();
	await tradeButton.click();
	const trade = page.locator('[data-testid="trade-dialog"]');
	await expect(trade).toBeVisible();
	await expectDialogFitsViewport(page, "trade-dialog");
	await expectNoHorizontalOverflow(page);
	await expect(page.locator('[data-testid="trade-send"]')).toBeDisabled();
	await expect(page.locator('[data-testid="trade-give-space-1"]')).toBeEnabled();
	await expect(page.locator('[data-testid="trade-give-space-5"]')).toBeDisabled();
	await expect(page.locator('[data-testid="trade-give-assets"]')).toContainText(
		"Upgraded — cannot trade",
	);
	await expect(page.locator('[data-testid="trade-take-space-6"]')).toBeDisabled();

	await page.locator('[data-testid="trade-credits-give"]').fill("120");
	await page.locator('[data-testid="trade-give-space-1"]').check();
	await page.locator('[data-testid="trade-credits-take"]').fill("40");
	await page.locator('[data-testid="trade-take-space-3"]').check();
	await expect(page.locator('[data-testid="trade-send"]')).toBeEnabled();
	await page.locator('[data-testid="trade-send"]').click();
	await expect(trade).toHaveCount(0);

	const review = page.locator('[data-testid="trade-review-dialog"]');
	await expect(review).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "trade-review");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	await expect(page.locator('[data-testid="trade-review-give"]')).toContainText("120 CR");
	await expect(page.locator('[data-testid="trade-review-give"]')).toContainText("Mercury");
	await expect(page.locator('[data-testid="trade-review-take"]')).toContainText("40 CR");
	await expect(page.locator('[data-testid="trade-review-take"]')).toContainText("Andromeda");
	await expectDialogFitsViewport(page, "trade-review-dialog");
	await expectNoHorizontalOverflow(page);

	await page.locator('[data-testid="trade-accept"]').click();
	await expect(review).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "0");
	await expect(page.locator('[data-tile-index="1"]')).toHaveAttribute("data-owner", "1");
	await expect(page.locator('[data-tile-index="3"]')).toHaveAttribute("data-owner", "0");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1420");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1580");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("completed a trade");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("Andromeda");

	// Second offer is declined: no credits or assets move.
	await page.locator('[data-testid="trade-button"]').click();
	await expect(trade).toBeVisible();
	await page.locator('[data-testid="trade-credits-give"]').fill("25");
	await page.locator('[data-testid="trade-send"]').click();
	await expect(review).toBeVisible();
	await page.locator('[data-testid="trade-decline"]').click();
	await expect(review).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1420");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1580");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("declined");
});

test("AI Pilot recipient accepts fair offers and declines lopsided offers deterministically", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openScenario(page, scenario({ seats: AI_SEATS }));
	const board = page.locator("[data-board]");
	const trade = page.locator('[data-testid="trade-dialog"]');

	await page.locator('[data-testid="trade-button"]').click();
	await expect(trade).toBeVisible();
	await page.locator('[data-testid="trade-credits-give"]').fill("100");
	await page.locator('[data-testid="trade-send"]').click();
	await expect(trade).toHaveCount(0);
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1400");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1600");
	await expect(board).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("completed a trade");

	await page.locator('[data-testid="trade-button"]').click();
	await expect(trade).toBeVisible();
	await page.locator('[data-testid="trade-credits-take"]').fill("100");
	await page.locator('[data-testid="trade-send"]').click();
	await expect(trade).toHaveCount(0);
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("declined");
	await expect(board).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1400");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1600");
});

test("AI-controlled auction and trade-review dialogs lock controls while header New Game works", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	const base = createGame(2, { players: AI_SEATS, rng: createSeededRng(12) });
	const auctionState: GameState = {
		...base,
		phase: "auction",
		pendingPrompt: null,
		pendingAuction: {
			spaceIndex: 2,
			triggerPlayerId: 0,
			bidderIds: [1],
			droppedIds: [],
			currentBidderId: 1,
			highBidderId: null,
			currentBid: 0,
			minIncrement: 3,
		},
	};
	await page.evaluate(async (next) => {
		const hook = (
			window as Window & {
				__xSpaceTest?: { loadState(state: GameState): void; cancelAi(): void };
			}
		).__xSpaceTest;
		if (!hook) throw new Error("Test hook window.__xSpaceTest is not installed");
		hook.loadState(next);
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
		hook.cancelAi();
	}, auctionState);
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	const auction = page.locator('[data-testid="auction-dialog"]');
	await expect(auction).toBeVisible();
	await expect(auction).toHaveAttribute("data-ai-locked", "true");
	await expect(page.locator('[data-testid="auction-bid"]')).toBeDisabled();
	await expect(page.locator('[data-testid="auction-bid-custom"]')).toBeDisabled();
	await expect(page.locator('[data-testid="auction-drop"]')).toBeDisabled();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	await expect(page.locator('[data-testid="new-game-button"]')).toBeVisible();
	await page.locator('[data-testid="new-game-button"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();

	const tradeState: GameState = {
		...base,
		phase: "trade-review",
		pendingPrompt: null,
		pendingTrade: {
			proposerId: 0,
			recipientId: 1,
			resumePhase: "awaiting-roll",
			offer: { ...emptyTradeOffer(), creditsFromProposer: 100 },
		},
	};
	await page.evaluate(async (next) => {
		const hook = (
			window as Window & {
				__xSpaceTest?: { loadState(state: GameState): void; cancelAi(): void };
			}
		).__xSpaceTest;
		if (!hook) throw new Error("Test hook window.__xSpaceTest is not installed");
		hook.loadState(next);
		await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
		hook.cancelAi();
	}, tradeState);
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	const review = page.locator('[data-testid="trade-review-dialog"]');
	await expect(review).toBeVisible();
	await expect(review).toHaveAttribute("data-ai-locked", "true");
	await expect(page.locator('[data-testid="trade-accept"]')).toBeDisabled();
	await expect(page.locator('[data-testid="trade-decline"]')).toBeDisabled();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	await page.locator('[data-testid="new-game-button"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
});

test("mid-auction reload restores the exact pending bid dialog and resolves cleanly", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 3);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await page.locator('[data-testid="buy-pass"]').click();
	await expect(page.locator('[data-testid="auction-dialog"]')).toBeVisible();
	await page.locator('[data-testid="auction-bid-input"]').fill("8");
	await page.locator('[data-testid="auction-bid-custom"]').click();
	await expect(page.locator('[data-testid="auction-current-bid"]')).toHaveText("8 CR");
	await expect(page.locator('[data-testid="auction-bidder"]')).toContainText("Commander 3");

	await page.reload();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "auction");
	const auction = page.locator('[data-testid="auction-dialog"]');
	await expect(auction).toBeVisible();
	await expect(page.locator('[data-testid="auction-current-bid"]')).toHaveText("8 CR");
	await expect(page.locator('[data-testid="auction-bidder"]')).toContainText("Commander 3");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "2");

	await page.locator('[data-testid="auction-bid"]').click();
	await expect(page.locator('[data-testid="auction-current-bid"]')).toHaveText("11 CR");
	await page.locator('[data-testid="auction-drop"]').click();
	await expect(auction).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-owner", "2");
	await expect(page.locator('[data-roster-player="2"]')).toContainText("1489");
});

test("mid-trade-review reload restores the offer dialog and accepts atomically", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			seats: HUMAN_SEATS,
			ownership: { 1: own(0), 3: own(1), 5: own(0, 1) },
		}),
	);
	await page.locator('[data-testid="trade-button"]').click();
	await page.locator('[data-testid="trade-credits-give"]').fill("120");
	await page.locator('[data-testid="trade-give-space-1"]').check();
	await page.locator('[data-testid="trade-credits-take"]').fill("40");
	await page.locator('[data-testid="trade-take-space-3"]').check();
	await page.locator('[data-testid="trade-send"]').click();
	await expect(page.locator('[data-testid="trade-review-dialog"]')).toBeVisible();

	await page.reload();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "trade-review");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	const review = page.locator('[data-testid="trade-review-dialog"]');
	await expect(review).toBeVisible();
	await expect(page.locator('[data-testid="trade-review-give"]')).toContainText("120 CR");
	await expect(page.locator('[data-testid="trade-review-take"]')).toContainText("Andromeda");

	await page.locator('[data-testid="trade-accept"]').click();
	await expect(review).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator('[data-tile-index="1"]')).toHaveAttribute("data-owner", "1");
	await expect(page.locator('[data-tile-index="3"]')).toHaveAttribute("data-owner", "0");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1420");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1580");
});

test("help documents auctions and trading without a trading nav entry or stale copy", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await page.locator('[data-testid="help-button"]').click();
	const help = page.locator('[data-testid="help-screen"]');
	await expect(help).toBeVisible();
	await expect(help).not.toContainText("No Trading");
	await expect(page.locator('nav[aria-label="Help sections"] a')).toHaveCount(7);
	await expect(page.locator('[data-testid="help-trading"]')).toBeVisible();
	await expect(page.locator('[data-testid="help-trading"]')).toContainText("Orbital Auctions");
	await expect(page.locator('[data-testid="help-trading"]')).toContainText("Direct Asset Trading");
	await expect(page.locator('[data-testid="help-trading"]')).toContainText(
		/upgraded planets or\s+Starbases are rejected/i,
	);
	await expect(page.locator('[data-testid="help-trading"]')).toContainText(
		"AI Pilots bid deterministically",
	);
	await expect(help).toContainText("Orbital Auction");
	await expect(help).toContainText("Trade Offer");
	await expectNoHorizontalOverflow(page);
});
