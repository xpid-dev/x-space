import { expect, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type { GameState, Ownership } from "../../src/lib/engine/types";
import {
	expectDialogSemantics,
	expectFocusTrapped,
	expectNoHorizontalOverflow,
	expectNoPageErrors,
	expectTouchTargets,
	trackPageErrors,
	waitForMotionSettled,
} from "./hardeningHelpers";
import { loadState, passPurchase, rollTo, startGame } from "./helpers";

test.beforeEach(({ page }) => trackPageErrors(page));
test.afterEach(({ page }) => expectNoPageErrors(page));

function baseGame(): GameState {
	return createGame(2);
}

function withOwnership(state: GameState, entries: Record<number, Ownership>): GameState {
	return {
		...state,
		ownership: state.ownership.map((entry, index) => entries[index] ?? entry),
	};
}

test("setup, help, board, and inspector keep focus, ARIA, overflow, and touch targets clean", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page, "body");

	await page.locator('[data-testid="help-button"]').click();
	await expectDialogSemantics(page, "help-screen");
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page, '[data-testid="help-screen"]');
	await expectFocusTrapped(page, '[data-testid="help-screen"]', 9);
	await expect(page.locator('nav[aria-label="Help sections"] a')).toHaveCount(7);
	await page.keyboard.press("Escape");
	await expect(page.locator('[data-testid="help-screen"]')).toHaveCount(0);

	await startGame(page, 2);
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page, "body");

	const tile = page.locator('[data-tile-index="1"]');
	await tile.focus();
	await page.keyboard.press("Enter");
	const inspector = page.locator('[data-testid="property-inspector"]');
	await expect(inspector).toBeVisible();
	await expectDialogSemantics(page, "property-inspector");
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page, '[data-testid="inspector-layer"]');
	await expectFocusTrapped(page, '[data-testid="property-inspector"]', 3);
	await page.keyboard.press("Shift+Tab");
	await expect(inspector.locator('[data-testid="inspector-close"]')).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(inspector).toHaveCount(0);
	await expect(tile).toBeFocused();
});

test("buy, upgrade, card, and takeover dialogs fit viewports with focus traps", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();

	const base = baseGame();
	const dialogs: readonly { id: string; state: GameState }[] = [
		{
			id: "buy-dialog",
			state: {
				...base,
				phase: "buy-decision",
				pendingPrompt: { spaceIndex: 1, playerId: 0 },
			},
		},
		{
			id: "upgrade-dialog",
			state: withOwnership(
				{
					...base,
					phase: "upgrade-decision",
					pendingPrompt: { spaceIndex: 1, playerId: 0 },
				},
				{ 1: { ownerId: 0, level: 1, mortgaged: false } },
			),
		},
		{
			id: "card-dialog",
			state: {
				...base,
				phase: "card-draw",
				pendingCard: { cardId: "cosmic-dust", playerId: 0, deck: "cosmic-anomaly" },
			},
		},
		{
			id: "takeover-dialog",
			state: withOwnership(
				{
					...base,
					phase: "takeover-decision",
					pendingPrompt: { spaceIndex: 1, playerId: 0 },
				},
				{ 1: { ownerId: 1, level: 0, mortgaged: false } },
			),
		},
	];

	for (const dialog of dialogs) {
		await loadState(page, dialog.state);
		await expectDialogSemantics(page, dialog.id);
		await expectNoHorizontalOverflow(page);
		await expectTouchTargets(page, `[data-testid="${dialog.id}"]`);
		await expectFocusTrapped(page, `[data-testid="${dialog.id}"]`, 3);
	}
});

test("auction, trade, review, liquidation, and victory dialogs fit viewports", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	const base = baseGame();

	const dialogs: readonly { id: string; state: GameState }[] = [
		{
			id: "auction-dialog",
			state: {
				...base,
				phase: "auction",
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
			},
		},
		{
			id: "trade-review-dialog",
			state: {
				...base,
				phase: "trade-review",
				pendingTrade: {
					proposerId: 0,
					recipientId: 1,
					resumePhase: "awaiting-roll",
					offer: {
						creditsFromProposer: 50,
						creditsFromRecipient: 0,
						spacesFromProposer: [],
						spacesFromRecipient: [],
						thrusterIdsFromProposer: [],
						thrusterIdsFromRecipient: [],
					},
				},
			},
		},
		{
			id: "liquidation-dialog",
			state: withOwnership(
				{
					...base,
					phase: "liquidation",
					debt: { amount: 120, creditorId: 1, reason: "rent" },
					players: base.players.map((player, index) =>
						index === 0 ? { ...player, credits: 20 } : player,
					),
				},
				{
					1: { ownerId: 0, level: 1, mortgaged: false },
					2: { ownerId: 0, level: 0, mortgaged: false },
				},
			),
		},
		{
			id: "victory-modal",
			state: {
				...base,
				phase: "game-over",
				winnerId: 0,
				victoryReason: "elimination",
				players: base.players.map((player, index) =>
					index === 1 ? { ...player, active: false, bankrupt: true, credits: 0 } : player,
				),
			},
		},
	];

	for (const dialog of dialogs) {
		await loadState(page, dialog.state);
		await expectDialogSemantics(page, dialog.id);
		await expectNoHorizontalOverflow(page);
		await expectTouchTargets(page, `[data-testid="${dialog.id}"]`);
		await expectFocusTrapped(page, `[data-testid="${dialog.id}"]`, 3);
	}

	const tradeState = withOwnership(
		{
			...base,
			phase: "awaiting-roll",
			players: base.players.map((player, index) =>
				index === 0 ? { ...player, credits: 900 } : player,
			),
		},
		{
			1: { ownerId: 0, level: 0, mortgaged: false },
			3: { ownerId: 1, level: 0, mortgaged: false },
		},
	);
	await loadState(page, tradeState);
	await page.locator('[data-testid="trade-button"]').click();
	await expectDialogSemantics(page, "trade-dialog");
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page, '[data-testid="trade-dialog"]');
	await expectFocusTrapped(page, '[data-testid="trade-dialog"]', 5);
	await page.locator('[data-testid="trade-cancel"]').click();
	await expect(page.locator('[data-testid="trade-dialog"]')).toHaveCount(0);
});

test("resume prompt traps keyboard focus and starts a fresh game", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 2);
	await rollTo(page, [1, 2], 0, 3);
	await passPurchase(page);
	await page.reload();
	const resumePrompt = page.locator('[data-testid="resume-prompt"]');
	const resumePanel = resumePrompt.locator('[role="dialog"]');
	await expect(resumePrompt).toBeVisible();
	await expect(resumePanel).toHaveAttribute("aria-modal", "true");
	await waitForMotionSettled(page, '[data-testid="resume-prompt"] [role="dialog"]');
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page, '[data-testid="resume-prompt"]');
	await expectFocusTrapped(page, '[data-testid="resume-prompt"] [role="dialog"]', 4);
	await page.keyboard.press("Tab");
	await expect(page.locator('[data-testid="resume-game"]')).toBeFocused();
	await page.keyboard.press("Tab");
	await expect(page.locator('[data-testid="start-new-game"]')).toBeFocused();
	await page.keyboard.press("Shift+Tab");
	await expect(page.locator('[data-testid="resume-game"]')).toBeFocused();
	await page.locator('[data-testid="start-new-game"]').click();
	await expect(page.locator('[data-testid="resume-prompt"]')).toHaveCount(0);
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
});
