import { expect, type Page, test } from "@playwright/test";
import { passPurchase } from "../../src/lib/engine/economy";
import { createGame, defaultPlayerSetup } from "../../src/lib/engine/game";
import { offerTrade } from "../../src/lib/engine/trading";
import type { GameState, Holding, PurchasableIndex } from "../../src/lib/engine/types";

const SAVE_KEY = "space-monopoly.save";

function give(state: GameState, index: PurchasableIndex, ownerId: number): GameState {
	const holding: Holding =
		index === 3 || index === 10 || index === 17 || index === 24
			? { status: "owned", ownerId, kind: "galaxy", mortgaged: false }
			: { status: "owned", ownerId, kind: "property", tier: 0, mortgaged: false };
	return { ...state, holdings: { ...state.holdings, [index]: holding } };
}

function auctionFixture(): GameState {
	const base = createGame(3, undefined, () => 0.5);
	return passPurchase({
		...base,
		players: base.players.map((player) => (player.id === 0 ? { ...player, position: 2 } : player)),
		phase: "purchase",
		resolution: { kind: "purchase", playerId: 0, space: 2 },
	}).state;
}

function tradeFixture(ai = false): GameState {
	const base = ai
		? createGame(
				2,
				{
					players: [
						defaultPlayerSetup(0),
						{ ...defaultPlayerSetup(1), controller: { type: "ai", profile: "conservative" } },
					],
					modifiers: { quickStart: false, turnLimit: false, hostileTakeover: false },
				},
				() => 0.5,
			)
		: createGame(2, undefined, () => 0.5);
	const state = ai ? give(base, 1, 1) : give(give(base, 1, 0), 2, 1);
	return offerTrade(
		state,
		1,
		ai ? [{ kind: "credits", amount: 500 }] : [{ kind: "credits", amount: 100 }],
		[{ kind: "sector", space: ai ? 1 : 2 }],
	).state;
}

async function loadState(page: Page, state: GameState): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.evaluate((fixture) => {
		const api = window.__spaceMonopolyE2E;
		if (!api) throw new Error("E2E seam is not installed");
		api.loadGame(fixture);
	}, state);
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

async function resume(page: Page): Promise<void> {
	await page.reload();
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

async function acknowledgeDecision(page: Page): Promise<void> {
	const handoff = page.locator("[data-decision-handoff]");
	await handoff.waitFor({ state: "visible" });
	await handoff.getByRole("button", { name: "Dismiss turn handoff" }).click();
	await expect(handoff).toHaveCount(0);
}

async function expectTouchTargets(page: Page): Promise<void> {
	const small = await page.evaluate(() => {
		const issues: string[] = [];
		for (const button of document.querySelectorAll<HTMLElement>(
			".auction-panel button, .trade-panel button, .trade-builder-dialog button",
		)) {
			if (!button.getClientRects().length) continue;
			if (button.getBoundingClientRect().height < 44) issues.push(button.textContent ?? "button");
		}
		return issues;
	});
	expect(small).toEqual([]);
}

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript(() => localStorage.setItem("space-monopoly.graphics", '"classic"'));
});

test("Orbital Auction rotates bids, drops the leader's opponent, and pays the winner once", async ({
	page,
}) => {
	await loadState(page, auctionFixture());
	const dialog = page.locator('[data-action-dialog][data-resolution="auction"]');
	const auctionPanel = page.locator("[data-auction-panel]");
	await expect(dialog).toBeVisible();
	await expect(auctionPanel).toHaveAttribute("data-current-bidder", "1");
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-decision-player", "1");
	await expect(page.locator(".commander-copy h2")).toHaveText("CASSINI-2");
	await expect(dialog.getByRole("button", { name: /QUICK BID/ })).toBeDisabled();
	await acknowledgeDecision(page);
	await expectTouchTargets(page);
	await dialog.getByRole("button", { name: /QUICK BID/ }).click();
	await expect(auctionPanel).toHaveAttribute("data-current-bidder", "2");
	await expect(page.locator(".commander-copy h2")).toHaveText("HELIOS-3");
	await acknowledgeDecision(page);
	await dialog.getByRole("button", { name: /QUICK BID/ }).click();
	await expect(auctionPanel).toHaveAttribute("data-current-bidder", "1");
	await acknowledgeDecision(page);
	await dialog.getByRole("button", { name: "DROP OUT", exact: true }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('article[data-space="2"]')).toHaveAttribute("data-owner", "2");
	const saved = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(saved.schemaVersion).toBe(3);
	expect(saved.state.players[2].credits).toBe(1480);
	await expect(page.locator(".dispatch-list")).toContainText("AUCTION WON");
});

test("Trade builder creates a Human offer and Accept transfers assets and credits atomically", async ({
	page,
}) => {
	const base = give(
		give(
			createGame(2, undefined, () => 0.5),
			1,
			0,
		),
		2,
		1,
	);
	await loadState(page, { ...base, phase: "roll", resolution: null });
	await page.getByRole("button", { name: "TRADE OFFER", exact: true }).click();
	const builder = page.locator("[data-trade-builder]");
	await expect(builder).toBeVisible();
	await expectTouchTargets(page);
	await builder.locator("#give-credits").fill("-10");
	await expect(builder).toContainText("Credits must be non-negative safe integers");
	await expect(builder.getByRole("button", { name: "TRANSMIT OFFER", exact: true })).toBeDisabled();
	await builder.locator("#give-credits").fill("100");
	await builder
		.locator('[data-trade-side="receive"]')
		.getByRole("button", { name: /02 · SECTOR/ })
		.click();
	await builder.getByRole("button", { name: "TRANSMIT OFFER", exact: true }).click();
	const dialog = page.locator('[data-action-dialog][data-resolution="trade"]');
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText("YOU RECEIVE");
	await expect(dialog.getByRole("button", { name: "ACCEPT TRADE", exact: true })).toBeDisabled();
	await acknowledgeDecision(page);
	await expect(page.locator(".commander-copy h2")).toHaveText("CASSINI-2");
	await dialog.getByRole("button", { name: "ACCEPT TRADE", exact: true }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('article[data-space="2"]')).toHaveAttribute("data-owner", "0");
	const saved = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(saved.state.players[0].credits).toBe(1400);
	expect(saved.state.players[1].credits).toBe(1600);
	await expect(page.locator(".dispatch-list")).toContainText("TRADE COMPLETE");
});

test("recipient handoff owns the trade perspective and decision controls", async ({ page }) => {
	await loadState(page, tradeFixture());
	const dialog = page.locator('[data-action-dialog][data-resolution="trade"]');
	const panel = page.locator("[data-trade-panel]");
	await expect(panel).toHaveAttribute("data-viewer", "1");
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-decision-player", "1");
	await expect(page.locator(".commander-copy h2")).toHaveText("CASSINI-2");
	const columns = dialog.locator(".trade-columns section");
	await expect(columns.nth(0)).toContainText("YOU RECEIVE");
	await expect(columns.nth(0)).toContainText("VANGUARD-1 gives");
	await expect(columns.nth(0)).toContainText("100 CR");
	await expect(columns.nth(1)).toContainText("YOU GIVE");
	await expect(columns.nth(1)).toContainText("CASSINI-2 gives");
	await expect(columns.nth(1)).toContainText("Venus");
	await expect(columns.nth(1)).toContainText("TIER 0");
	await expect(dialog.getByRole("button", { name: "ACCEPT TRADE", exact: true })).toBeDisabled();
	await acknowledgeDecision(page);
	await expect(dialog.getByRole("button", { name: "ACCEPT TRADE", exact: true })).toBeEnabled();
	await dialog.getByRole("button", { name: "DECLINE", exact: true }).click();
});

test("Decline restores the original turn without changing either portfolio", async ({ page }) => {
	await loadState(page, tradeFixture());
	const dialog = page.locator('[data-action-dialog][data-resolution="trade"]');
	await expect(dialog).toBeVisible();
	await acknowledgeDecision(page);
	await dialog.getByRole("button", { name: "DECLINE", exact: true }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "roll");
	await expect(page.locator('article[data-space="2"]')).toHaveAttribute("data-owner", "1");
	await expect(page.locator(".dispatch-list")).toContainText("TRADE DECLINED");
});

test("AI recipient evaluates and accepts a fair offer through the decision seat", async ({
	page,
}) => {
	await loadState(page, tradeFixture(true));
	await expect(page.locator("[data-trade-panel]")).toHaveCount(0);
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "roll");
	await expect(page.locator('article[data-space="1"]')).toHaveAttribute("data-owner", "0");
	const saved = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(saved.state.players[0].credits).toBe(1000);
	expect(saved.state.players[1].credits).toBe(2000);
});

test("retained trade controls cannot dispatch twice during the animated exit", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadState(page, tradeFixture());
	const dialog = page.locator('[data-action-dialog][data-resolution="trade"]');
	await acknowledgeDecision(page);
	const accept = dialog.getByRole("button", { name: "ACCEPT TRADE", exact: true });
	await accept.focus();
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "roll");
	await expect(dialog).toHaveCount(0);
	const saved = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(saved.state.phase).toBe("roll");
	expect(saved.state.players[0].credits).toBe(1400);
	expect(
		(await page.locator(".dispatch-list").textContent())?.match(/TRADE COMPLETE/g),
	).toHaveLength(1);
	expect(errors).toEqual([]);
});

test("retained auction controls cannot bid against a newer resolution", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadState(page, auctionFixture());
	const dialog = page.locator('[data-action-dialog][data-resolution="auction"]');
	await acknowledgeDecision(page);
	const quickBid = dialog.getByRole("button", { name: /QUICK BID/ });
	await quickBid.focus();
	await page.keyboard.press("Enter");
	await page.keyboard.press("Enter");
	await expect(page.locator("[data-auction-panel]")).toHaveAttribute("data-current-bidder", "2");
	await expect(page.locator("[data-auction-panel]")).toHaveAttribute("data-current-bid", "10");
	expect(errors).toEqual([]);
});

test("mid-auction and mid-trade reloads restore the pending decision", async ({ page }) => {
	await loadState(page, auctionFixture());
	const auction = page.locator('[data-action-dialog][data-resolution="auction"]');
	await acknowledgeDecision(page);
	await auction.getByRole("button", { name: /QUICK BID/ }).click();
	await expect(page.locator("[data-auction-panel]")).toHaveAttribute("data-current-bidder", "2");
	const dispatchBeforeReload = await page.locator(".dispatch-list").textContent();
	await resume(page);
	await expect(page.locator("[data-auction-panel]")).toHaveAttribute("data-current-bidder", "2");
	await expect(page.locator(".dispatch-list")).toHaveText(dispatchBeforeReload ?? "");
	await page.evaluate((key) => localStorage.removeItem(key), SAVE_KEY);
	await page.reload();
	await loadState(page, tradeFixture());
	await resume(page);
	const trade = page.locator('[data-action-dialog][data-resolution="trade"]');
	await expect(trade).toBeVisible();
	await acknowledgeDecision(page);
	await trade.getByRole("button", { name: "ACCEPT TRADE", exact: true }).click();
	await expect(trade).toHaveCount(0);
});
