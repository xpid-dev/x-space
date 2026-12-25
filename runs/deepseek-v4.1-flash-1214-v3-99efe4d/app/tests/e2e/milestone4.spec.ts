import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type { GameState, Ownership } from "../../src/lib/engine/types";
import { endTurnTo, expectSettled, loadState, passPurchase, rollTo, startGame } from "./helpers";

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

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(1);
}

async function expectTouchTargetsIn(page: Page, selector: string): Promise<void> {
	const buttons = await page
		.locator(selector)
		.locator("button")
		.evaluateAll((nodes) =>
			nodes
				.filter((node) => {
					const rect = node.getBoundingClientRect();
					return rect.width > 0 && rect.height > 0;
				})
				.map((node) => {
					const rect = node.getBoundingClientRect();
					return {
						label: (node.textContent ?? node.getAttribute("aria-label") ?? "").trim(),
						width: rect.width,
						height: rect.height,
					};
				}),
		);
	for (const button of buttons) {
		expect(button.width, `width of ${button.label}`).toBeGreaterThanOrEqual(44);
		expect(button.height, `height of ${button.label}`).toBeGreaterThanOrEqual(44);
	}
}

function scenario(round: number, ownership: Record<number, Ownership>): GameState {
	const base = createGame(2);
	return {
		...base,
		round,
		ownership: base.ownership.map((entry, index) => ownership[index] ?? entry),
	};
}

test("auto-save restores an in-progress match after reload and continues cleanly", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);
	await rollTo(page, [1, 2], 0, 3);
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await page.locator('[data-testid="buy-buy"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toHaveCount(0);
	await endTurnTo(page, 1);

	const savedBeforeReload = await page.evaluate(() => localStorage.getItem("x-space:save"));
	expect(savedBeforeReload).not.toBeNull();

	await page.reload();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	const prompt = page.locator('[data-testid="resume-prompt"]');
	await expect(prompt).toBeVisible();
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-round", "1");
	await expect(page.locator('[data-testid="resume-summary"]')).toHaveAttribute("data-players", "2");
	await expect(prompt).toContainText("Commander 2");
	await expectNoHorizontalOverflow(page);
	await expectTouchTargetsIn(page, '[data-testid="resume-prompt"]');

	await page.locator('[data-testid="resume-game"]').click();
	await expect(prompt).toHaveCount(0);
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	await expect(page.locator('[data-owner="0"]')).toHaveCount(1);
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1320");
	await expect(page.locator(".log-line").first()).toBeVisible();

	await rollTo(page, [1, 2], 1, 3);
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1475");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1345");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
});

test("Start New Game discards the save and corrupt or incompatible saves clear silently", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);
	await rollTo(page, [1, 2], 0, 3);
	await passPurchase(page);
	await page.reload();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="start-new-game"]').click();
	await expect(page.locator('[data-testid="resume-prompt"]')).toHaveCount(0);
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	expect(await page.evaluate(() => localStorage.getItem("x-space:save"))).toBeNull();

	for (const corrupt of [
		"{not-json",
		JSON.stringify({ schemaVersion: 999, savedAt: 1, state: {}, lastConfig: null, log: [] }),
	]) {
		await page.evaluate((value) => localStorage.setItem("x-space:save", value), corrupt);
		await page.reload();
		await expect(page.locator('[data-screen="setup"]')).toBeVisible();
		await expect(page.locator('[data-testid="resume-prompt"]')).toHaveCount(0);
		expect(await page.evaluate(() => localStorage.getItem("x-space:save"))).toBeNull();
	}

	const terminal = createGame(2);
	await loadState(page, {
		...terminal,
		phase: "game-over",
		winnerId: 0,
		victoryReason: "elimination",
	});
	expect(await page.evaluate(() => localStorage.getItem("x-space:save"))).not.toBeNull();
	await page.reload();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-testid="resume-prompt"]')).toHaveCount(0);
	expect(await page.evaluate(() => localStorage.getItem("x-space:save"))).toBeNull();
});

test("Sector Inspector shows owner, upgrade cost, and full rent table without disrupting turn", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);
	await page.locator('[data-tile-index="1"]').click();
	const inspector = page.locator('[data-testid="property-inspector"]');
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Mercury");
	await expect(page.locator('[data-testid="inspector-owner"]')).toContainText("Unclaimed");
	await expect(inspector).toContainText("30 CR");
	await expect(page.locator('[data-testid="inspector-active-rent"]')).toContainText("0 CR");
	await expect(inspector.locator("[data-tier]")).toHaveCount(5);
	await expect(inspector.locator('[data-tier="0"]')).toContainText("10 CR");
	await expect(inspector.locator('[data-tier="4"]')).toContainText("250 CR");
	await expectNoHorizontalOverflow(page);
	await expectTouchTargetsIn(page, '[data-testid="inspector-layer"]');

	await page.locator('[data-testid="inspector-close"]').click();
	await expect(inspector).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator('[data-testid="roll-button"]')).toBeEnabled();
	await rollTo(page, [1, 1], 0, 2);
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await page.locator('[data-testid="buy-pass"]').click();
});

test("Inspector reflects owner, pair bonus, Market Surge, and works for every sector kind", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await loadState(
		page,
		scenario(5, {
			1: { ownerId: 0, level: 2, mortgaged: false },
			2: { ownerId: 0, level: 0, mortgaged: false },
			3: { ownerId: 1, level: 0, mortgaged: false },
		}),
	);

	await page.locator('[data-tile-index="1"]').click();
	const inspector = page.locator('[data-testid="property-inspector"]');
	await expect(inspector).toBeVisible();
	await expect(page.locator('[data-testid="inspector-owner"]')).toContainText("Player 1");
	await expect(page.locator('[data-testid="inspector-active-rent"]')).toContainText("540 CR");
	await expect(page.locator('[data-testid="inspector-surge"]')).toContainText("×3");
	await expect(inspector.locator('[data-tier="2"]')).toContainText("540 CR");
	await expect(inspector.locator('[data-tier="4"]')).toContainText("1500 CR");
	await page.keyboard.press("Escape");
	await expect(inspector).toHaveCount(0);

	// Keyboard Enter opens a Galaxy inspector, Escape closes it and restores focus to the tile.
	const galaxyTile = page.locator('[data-tile-index="3"]');
	await galaxyTile.focus();
	await page.keyboard.press("Enter");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Andromeda");
	await expect(inspector.locator("[data-galaxy-count]")).toHaveCount(4);
	await expect(inspector.locator('[data-galaxy-count="1"]')).toContainText("75 CR");
	await page.keyboard.press("Escape");
	await expect(inspector).toHaveCount(0);
	await expect(galaxyTile).toBeFocused();

	for (const index of [0, 4, 7, 14]) {
		await page.locator(`[data-tile-index="${index}"]`).click();
		await expect(inspector).toBeVisible();
		await expectNoHorizontalOverflow(page);
		await page.locator('[data-testid="inspector-backdrop"]').click({ position: { x: 8, y: 8 } });
		await expect(inspector).toHaveCount(0);
	}
});

test("Mute toggle persists across reloads and keeps audio cues silent", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 2);
	const mute = page.locator('[data-testid="mute-toggle"]');
	await expect(mute).toHaveAttribute("aria-pressed", "false");
	await expect(mute).toHaveAttribute("aria-label", "Mute sound effects");
	await expect(mute).toBeVisible();
	await mute.click();
	await expect(mute).toHaveAttribute("aria-pressed", "true");
	await expect(mute).toHaveAttribute("data-muted", "true");
	await expect(mute).toHaveAttribute("aria-label", "Unmute sound effects");
	expect(await page.evaluate(() => localStorage.getItem("x-space:muted"))).toBe("1");

	await rollTo(page, [1, 2], 0, 3);
	await passPurchase(page);
	await page.reload();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(mute).toHaveAttribute("aria-pressed", "true");
	await expect(mute).toHaveAttribute("data-muted", "true");

	await mute.click();
	await expect(mute).toHaveAttribute("aria-pressed", "false");
	expect(await page.evaluate(() => localStorage.getItem("x-space:muted"))).toBe("0");
	await endTurnTo(page, 1);
	await rollTo(page, [1, 2], 1, 3);
	await passPurchase(page);
	await page.reload();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-testid="mute-toggle"]')).toHaveAttribute(
		"aria-pressed",
		"false",
	);
	await expect(page.locator(".log-line").first()).toBeVisible();
});

test("resumed turn state survives a mid-decision reload after page refresh", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 2);
	await rollTo(page, [3, 3], 0, 6);
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await page.reload();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="resume-game"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "buy-decision");
	await expectSettled(page, 0, 6);
	await page.locator('[data-testid="buy-buy"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toHaveCount(0);
	await expect(page.locator('[data-owner="0"]')).toHaveCount(1);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
});
