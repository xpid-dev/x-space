import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type {
	GamePhase,
	GameState,
	Ownership,
	PendingDebt,
	Player,
	UpgradeLevel,
} from "../../src/lib/engine/types";
import {
	endTurnTo,
	expectSettled,
	finishUpgrade,
	loadState,
	passPurchase,
	queueDice,
	rollTo,
	startGame,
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

function own(ownerId: number, level: UpgradeLevel = 0, mortgaged = false): Ownership {
	return { ownerId, level, mortgaged };
}

function scenario(options: {
	playerCount?: 2 | 3 | 4;
	ownership?: Record<number, Ownership>;
	players?: Partial<Player>[];
	currentPlayerIndex?: number;
	phase?: GamePhase;
	debt?: PendingDebt | null;
}): GameState {
	const base = createGame(options.playerCount ?? 2);
	return {
		...base,
		currentPlayerIndex: options.currentPlayerIndex ?? 0,
		phase: options.phase ?? base.phase,
		debt: options.debt === undefined ? base.debt : options.debt,
		ownership: base.ownership.map((entry, index) => options.ownership?.[index] ?? entry),
		players: base.players.map((player, index) => ({
			...player,
			...(options.players?.[index] ?? {}),
		})),
	};
}

async function openScenario(page: Page, state: GameState): Promise<void> {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await loadState(page, state);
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

test("buy dialog transitions, claims Venus, and pass leaves Phobos unclaimed", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 2);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();

	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "buy-decision");
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await expectSettled(page, 0, 2);
	await expectDialogFitsViewport(page, "buy-dialog");

	const animations = await page.evaluate(() => {
		const dialog = document.querySelector<HTMLElement>('[data-testid="buy-dialog"]');
		const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
		return {
			dialog: dialog ? getComputedStyle(dialog).animationName : "",
			overlay: overlay ? getComputedStyle(overlay).animationName : "",
		};
	});
	expect(animations.dialog).not.toBe("none");
	expect(animations.overlay).not.toBe("none");

	await page.locator('[data-testid="buy-buy"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");

	const venus = page.locator('[data-tile-index="2"]');
	await expect(venus).toHaveAttribute("data-owner", "0");
	await expect(venus).toHaveAttribute("data-upgrade-level", "0");
	await expect(venus.locator("[data-owner-badge]")).toHaveText("P1");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,440 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("claimed Venus");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("60 CR");
	await expect(
		page.locator('[data-testid="activity-log"] [data-scroll-area-viewport]'),
	).toHaveCount(1);

	await endTurnTo(page, 1);
	await rollTo(page, [3, 3], 1, 6);
	await passPurchase(page);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	const phobos = page.locator('[data-tile-index="6"]');
	expect(await phobos.getAttribute("data-owner")).toBeNull();
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("passed on Phobos");
});

test("prefers-reduced-motion opens and closes action dialogs instantly", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await startGame(page, 2);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();

	const animations = await page.evaluate(() => {
		const dialog = document.querySelector<HTMLElement>('[data-testid="buy-dialog"]');
		const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
		return {
			dialog: dialog ? getComputedStyle(dialog).animationName : "",
			overlay: overlay ? getComputedStyle(overlay).animationName : "",
			dialogAnimations: dialog?.getAnimations().length ?? -1,
		};
	});
	expect(animations.dialog).toBe("none");
	expect(animations.overlay).toBe("none");
	expect(animations.dialogAnimations).toBe(0);

	await page.locator('[data-testid="buy-pass"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toHaveCount(0);
	await expect(page.locator('[data-testid="auction-dialog"]')).toBeVisible();
	const auctionAnimations = await page.evaluate(() => {
		const dialog = document.querySelector<HTMLElement>('[data-testid="auction-dialog"]');
		return {
			dialog: dialog ? getComputedStyle(dialog).animationName : "",
			dialogAnimations: dialog?.getAnimations().length ?? -1,
		};
	});
	expect(auctionAnimations.dialog).toBe("none");
	expect(auctionAnimations.dialogAnimations).toBe(0);
	await page.locator('[data-testid="auction-drop"]').click();
	await expect(page.locator('[data-testid="auction-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
});

test("rent transfers automatically with System Bonus and galaxy scaling", async ({ page }) => {
	await openScenario(
		page,
		scenario({
			currentPlayerIndex: 1,
			ownership: { 1: own(0), 2: own(0) },
			players: [{ credits: 1000 }, { credits: 1500 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 1, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,476 CR");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1024");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("paid 24 CR rent");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("System Bonus");

	await loadState(
		page,
		scenario({
			currentPlayerIndex: 1,
			ownership: { 3: own(0), 10: own(0), 17: own(0) },
			players: [{ credits: 1000 }, { credits: 1500 }],
		}),
	);
	await queueDice(page, [[1, 2]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 1, 3);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,400 CR");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1100");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("paid 100 CR rent");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("3 galaxies");
});

test("on-landing upgrades build three Outposts and a Starbase, then scale rent", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			ownership: { 1: own(0), 2: own(0) },
			players: [{ credits: 1500 }, { credits: 1500 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 0, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "upgrade-decision");
	await expect(page.locator('[data-testid="upgrade-dialog"]')).toBeVisible();
	await expectDialogFitsViewport(page, "upgrade-dialog");

	const venus = page.locator('[data-tile-index="2"]');
	for (let level = 1; level <= 4; level += 1) {
		await expect(page.locator('[data-testid="upgrade-build"]')).toBeEnabled();
		await page.locator('[data-testid="upgrade-build"]').click();
		await expect(venus).toHaveAttribute("data-upgrade-level", String(level));
	}
	await expect(page.locator('[data-testid="upgrade-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(venus.locator("[data-upgrade-icon]")).toHaveAttribute(
		"data-upgrade-icon",
		"starbase",
	);
	await expect(venus.locator("[data-upgrade-icon]")).toHaveCount(1);
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,380 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("Outpost 1");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("built a Starbase");

	const logMetrics = await page.evaluate(() => {
		const viewport = document.querySelector<HTMLElement>(
			'[data-testid="activity-log"] [data-scroll-area-viewport]',
		);
		return viewport
			? { scrollHeight: viewport.scrollHeight, clientHeight: viewport.clientHeight }
			: null;
	});
	expect(logMetrics).not.toBeNull();
	if (logMetrics) {
		expect(logMetrics.scrollHeight).toBeGreaterThan(logMetrics.clientHeight);
	}

	await endTurnTo(page, 1);
	await rollTo(page, [1, 1], 1, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="hud"]')).toContainText("950 CR");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1930");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("paid 550 CR rent");
});

test("liquidation settles debt by selling an upgrade or mortgaging a property", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			currentPlayerIndex: 1,
			ownership: { 1: own(0), 2: own(0), 6: own(1, 1) },
			players: [{ credits: 1000 }, { credits: 10 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 1, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "liquidation");
	await expect(page.locator('[data-testid="liquidation-dialog"]')).toBeVisible();
	await expectDialogFitsViewport(page, "liquidation-dialog");
	await expect(page.locator('[data-testid="liquidation-debt"]')).toContainText("24");
	await expect(page.locator('[data-testid="liquidation-credits"]')).toContainText("10 CR");

	await page.locator('[data-testid="sell-upgrade-6"]').click();
	await expect(page.locator('[data-testid="liquidation-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-tile-index="6"]')).toHaveAttribute("data-upgrade-level", "0");
	await expect(page.locator('[data-tile-index="6"]')).toHaveAttribute("data-owner", "1");
	await expect(page.locator('[data-testid="hud"]')).toContainText("11 CR");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("1024");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("sold an Outpost");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("debt cleared");

	await loadState(
		page,
		scenario({
			currentPlayerIndex: 1,
			ownership: { 1: own(0), 2: own(0), 6: own(1, 0) },
			players: [{ credits: 1000 }, { credits: 10 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "liquidation");
	await page.locator('[data-testid="mortgage-6"]').click();
	await expect(page.locator('[data-testid="liquidation-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	const phobos = page.locator('[data-tile-index="6"]');
	await expect(phobos).toHaveAttribute("data-mortgaged", "true");
	await expect(phobos).toHaveAttribute("data-owner", "1");
	await expect(page.locator('[data-testid="hud"]')).toContainText("36 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("mortgaged Phobos");
});

test("bankruptcy releases assets and lifts the surviving commander to victory", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			ownership: { 1: own(0), 2: own(1) },
			players: [{ credits: 5 }, { credits: 1500 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 0, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "liquidation");
	await page.locator('[data-testid="declare-bankruptcy"]').click();

	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "game-over");
	await expect(page.locator('[data-testid="victory-modal"]')).toBeVisible();
	await expectDialogFitsViewport(page, "victory-modal");
	await expect(page.locator('[data-testid="victory-modal"]')).toContainText("Player 2 Wins");
	await expect(page.locator('[data-testid="standing-1"]')).toContainText("Victorious");
	await expect(page.locator('[data-testid="standing-0"]')).toContainText("Eliminated");
	expect(await page.locator('[data-tile-index="1"]').getAttribute("data-owner")).toBeNull();
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-owner", "1");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1505");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("declared bankruptcy");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText(
		"wins — last commander standing",
	);

	await page.locator('[data-testid="victory-new-game"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-screen="board"]')).toHaveCount(0);
});

test("eliminated players are skipped in 3-player turn order without ending the game", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			playerCount: 3,
			ownership: { 1: own(0), 2: own(1) },
			players: [{ credits: 0 }, { credits: 1500 }, { credits: 1500 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "liquidation");
	await page.locator('[data-testid="declare-bankruptcy"]').click();

	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "1");
	await expect(page.locator('[data-testid="victory-modal"]')).toHaveCount(0);
	await expect(page.locator('[data-roster-player="0"]')).toHaveAttribute("data-bankrupt", "true");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("OUT");
	expect(await page.locator('[data-tile-index="1"]').getAttribute("data-owner")).toBeNull();

	await rollTo(page, [2, 3], 1, 5);
	await passPurchase(page);
	await endTurnTo(page, 2);
	await rollTo(page, [2, 3], 2, 5);
	await passPurchase(page);
	await endTurnTo(page, 1);
});

test("a planet without its pair caps at three Outposts", async ({ page }) => {
	await openScenario(
		page,
		scenario({
			ownership: { 2: own(0, 2) },
			players: [{ credits: 1500 }, { credits: 1500 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "upgrade-decision");
	await page.locator('[data-testid="upgrade-build"]').click();
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-upgrade-level", "3");
	await expect(page.locator('[data-testid="upgrade-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-tile-index="2"] [data-upgrade-icon]')).toHaveAttribute(
		"data-upgrade-icon",
		"outpost",
	);
});

test("declining an upgrade ends the turn with no ownership change", async ({ page }) => {
	await openScenario(
		page,
		scenario({
			ownership: { 2: own(0) },
			players: [{ credits: 1500 }, { credits: 1500 }],
		}),
	);
	await queueDice(page, [[1, 1]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator('[data-testid="upgrade-dialog"]')).toBeVisible();
	await finishUpgrade(page);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-upgrade-level", "0");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
});
