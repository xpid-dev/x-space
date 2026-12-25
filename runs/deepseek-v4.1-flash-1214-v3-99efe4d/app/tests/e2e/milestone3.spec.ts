import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type {
	CardDeck,
	DeckState,
	GameModifiers,
	GamePhase,
	GameState,
	Ownership,
	Player,
} from "../../src/lib/engine/types";
import {
	endTurnTo,
	expectSettled,
	loadState,
	passPurchase,
	rollTo,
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

function scenario(options: {
	playerCount?: 2 | 3 | 4;
	modifiers?: Partial<GameModifiers>;
	ownership?: Record<number, Ownership>;
	players?: Partial<Record<number, Partial<Player>>>;
	decks?: Partial<Record<CardDeck, DeckState>>;
	currentPlayerIndex?: number;
	phase?: GamePhase;
	round?: number;
}): GameState {
	const base = createGame(options.playerCount ?? 2, { modifiers: options.modifiers });
	return {
		...base,
		currentPlayerIndex: options.currentPlayerIndex ?? base.currentPlayerIndex,
		phase: options.phase ?? base.phase,
		round: options.round ?? base.round,
		ownership: base.ownership.map((entry, index) => options.ownership?.[index] ?? entry),
		players: base.players.map((player, index) => ({
			...player,
			...(options.players?.[index] ?? {}),
		})),
		decks: {
			...base.decks,
			...options.decks,
		},
	};
}

async function openScenario(page: Page, state: GameState): Promise<void> {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await loadState(page, state);
}

async function expectDialogFits(page: Page, testId: string): Promise<void> {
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

test("setup configures names, ship colors/icons, and optional modifiers", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	for (const key of ["quickStart", "turnLimit", "hostileTakeover"]) {
		await expect(page.locator(`[data-testid="modifier-${key}"]`)).toHaveAttribute(
			"aria-checked",
			"false",
		);
	}

	await page.locator('[data-testid="player-name-0"]').fill("Nova");
	await page.locator('[data-testid="player-name-1"]').fill("Vega");
	await page.locator('[data-testid="player-0-color-rose"]').click();
	await page.locator('[data-testid="player-0-icon-star"]').click();
	await page.locator('[data-testid="player-1-color-emerald"]').click();
	await page.locator('[data-testid="player-1-icon-orbit"]').click();
	await expect(page.locator('[data-testid="player-0-color-rose"]')).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(page.locator('[data-testid="player-0-icon-star"]')).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await expect(page.locator(".preview-name")).toHaveText(["Nova", "Vega"]);

	await page.locator('[data-testid="modifier-quickStart"]').click();
	await page.locator('[data-testid="modifier-turnLimit"]').click();
	await expect(page.locator('[data-testid="modifier-quickStart"]')).toHaveAttribute(
		"aria-checked",
		"true",
	);
	await expect(page.locator('[data-testid="modifier-turnLimit"]')).toHaveAttribute(
		"aria-checked",
		"true",
	);
	await expect(page.locator('[data-testid="modifier-hostileTakeover"]')).toHaveAttribute(
		"aria-checked",
		"false",
	);

	await page.locator('[data-testid="start-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	const hud = page.locator('[data-testid="hud"]');
	await expect(hud).toContainText("Nova");
	await expect(hud).toContainText("Round 1 / 20");
	await expect(hud).toContainText("Quick Start · Turn Limit 20");
	await expect(hud).toContainText("1,500 CR");
	await expect(page.locator('[data-roster-player="0"]')).toContainText("Nova");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("Vega");
	await expect(token(page, 0)).toHaveAttribute("data-ship-icon", "star");
	await expect(token(page, 1)).toHaveAttribute("data-ship-icon", "orbit");
	const colors = await page.evaluate(() =>
		[0, 1].map((id) => {
			const el = document.querySelector<HTMLElement>(`.ship-token[data-player-id="${id}"]`);
			return el ? getComputedStyle(el).getPropertyValue("--player-color").trim() : null;
		}),
	);
	expect(colors).toEqual(["#f472b6", "#34d399"]);
	await expect(page.locator('[data-owner="0"]')).toHaveCount(2);
	await expect(page.locator('[data-owner="1"]')).toHaveCount(2);
});

test("help opens from setup and board HUD without disrupting the active turn", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await page.locator('[data-testid="help-button"]').click();
	const help = page.locator('[data-testid="help-screen"]');
	await expect(help).toBeVisible();
	for (const copy of [
		"How to Play Space Monopoly",
		"1,500 CR",
		"Wormhole Alpha",
		"Galaxies / Warp Gates",
		"System Bonus",
		"Liquidation & Bankruptcy",
		"Cosmic Anomaly",
		"Subspace Transmission",
		"Gravity Surge",
		"Solar Flare",
		"Hyperjump",
		"Mining Dividend",
		"Escape Thrusters",
		"Hull Repair",
		"Quick Start",
		"Turn Limit",
		"Hostile Takeover",
		"Controls & Interface",
	]) {
		await expect(help).toContainText(copy);
	}
	await expectDialogFits(page, "help-screen");
	await expect(page.locator('nav[aria-label="Help sections"] a')).toHaveCount(7);
	await page.locator('nav[aria-label="Help sections"] a').filter({ hasText: "Cards" }).click();
	await expect
		.poll(async () =>
			page.locator("#help-cards").evaluate((el) => {
				const body = el.closest<HTMLElement>('[data-testid="help-body"]');
				if (!body) return false;
				const targetRect = el.getBoundingClientRect();
				const bodyRect = body.getBoundingClientRect();
				return targetRect.top >= bodyRect.top - 1 && targetRect.top < bodyRect.bottom - 24;
			}),
		)
		.toBe(true);
	await expect(help).toBeVisible();
	await page.locator('[data-testid="help-close"]').click();
	await expect(help).toHaveCount(0);
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();

	await page.locator('[data-testid="start-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	await rollTo(page, [1, 1], 0, 2);
	await passPurchase(page);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");

	await page.locator('[data-testid="help-button"]').click();
	await expect(help).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "0");
	await page.keyboard.press("Escape");
	await expect(help).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="end-turn-button"]')).toBeEnabled();
	await endTurnTo(page, 1);
});

test("turn handoff banner announces the active commander and resets on turn changes", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);
	const banner = page.locator('[data-testid="turn-banner"]');
	await expect(banner).toBeVisible();
	await expect(banner).toHaveAttribute("data-turn-player", "0");
	await expect(banner).toContainText("Commander 1");
	await expect(banner).toContainText("Round 1");
	const animation = await banner.evaluate((el) => getComputedStyle(el).animationName);
	expect(animation).not.toBe("none");
	await expect(banner).toHaveCount(0);

	await rollTo(page, [1, 1], 0, 2);
	await passPurchase(page);
	await endTurnTo(page, 1);
	await expect(banner).toBeVisible();
	await expect(banner).toHaveAttribute("data-turn-player", "1");
	await expect(banner).toContainText("Commander 2");
});

test("turn handoff banner never resizes the board or interrupts in-flight movement", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);
	const banner = page.locator('[data-testid="turn-banner"]');
	await expect(banner).toBeVisible();

	await page.evaluate(() => {
		const board = document.querySelector<HTMLElement>("[data-board]");
		if (!board) throw new Error("board missing");
		const probe = { boardResizes: 0 };
		(window as Window & { __turnBannerProbe?: { boardResizes: number } }).__turnBannerProbe = probe;
		new ResizeObserver(() => {
			probe.boardResizes += 1;
		}).observe(board);
	});

	const snapshot = () =>
		page.evaluate(() => {
			const rect = (el: Element | null) => {
				if (!el) return null;
				const r = el.getBoundingClientRect();
				return { left: r.left, top: r.top, width: r.width, height: r.height };
			};
			const board = document.querySelector("[data-board]");
			return {
				header: rect(document.querySelector("header")),
				board: rect(board),
				tile: rect(board?.querySelector('[data-tile-index="14"]') ?? null),
				hud: rect(board?.querySelector('[data-testid="hud"]') ?? null),
			};
		});
	const settleLayout = async () => {
		await page.evaluate(
			() =>
				new Promise<void>((resolve) => {
					requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
				}),
		);
	};

	await settleLayout();
	await page.evaluate(() => {
		const probe = (window as Window & { __turnBannerProbe?: { boardResizes: number } })
			.__turnBannerProbe;
		if (probe) probe.boardResizes = 0;
	});
	const baseline = await snapshot();
	await expect(banner).toHaveCount(0);
	await settleLayout();
	expect(await snapshot()).toEqual(baseline);

	await rollTo(page, [1, 1], 0, 2);
	await passPurchase(page);
	await endTurnTo(page, 1);
	await expect(banner).toBeVisible();
	await expect(page.locator('[data-testid="turn-banner-slot"]')).toHaveAttribute(
		"data-active",
		"true",
	);
	expect(await snapshot()).toEqual(baseline);
	await expect(banner).toHaveCount(0);
	await expect(page.locator('[data-testid="turn-banner-slot"]')).toHaveAttribute(
		"data-active",
		"false",
	);
	await settleLayout();
	expect(await snapshot()).toEqual(baseline);
	const resizes = await page.evaluate(
		() =>
			(window as Window & { __turnBannerProbe?: { boardResizes: number } }).__turnBannerProbe
				?.boardResizes ?? -1,
	);
	expect(resizes).toBe(0);
});

test("turn handoff banner respects prefers-reduced-motion", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await startGame(page, 2);
	const banner = page.locator('[data-testid="turn-banner"]');
	await expect(banner).toBeVisible();
	const motion = await banner.evaluate((el) => ({
		animation: getComputedStyle(el).animationName,
		animations: el.getAnimations().length,
	}));
	expect(motion.animation).toBe("none");
	expect(motion.animations).toBe(0);
	await expect(banner).toHaveCount(0);
});

test("card dialog draws deterministically, animates, and applies a credit card", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			decks: { "cosmic-anomaly": { drawPile: ["meteor-shower", "cosmic-dust"], discardPile: [] } },
		}),
	);
	await rollTo(page, [1, 3], 0, 4);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "card-draw");
	const dialog = page.locator('[data-testid="card-dialog"]');
	await expect(dialog).toBeVisible();
	await expect(dialog.locator('[data-card-id="cosmic-dust"]')).toBeVisible();
	await expect(page.locator('[data-testid="card-summary"]')).toContainText("30 CR");
	await expect(page.locator('[data-testid="activity-log"]')).not.toContainText("Cosmic Dust");
	const animations = await page.evaluate(() => {
		const content = document.querySelector<HTMLElement>('[data-testid="card-dialog"]');
		const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
		return {
			dialog: content ? getComputedStyle(content).animationName : "",
			overlay: overlay ? getComputedStyle(overlay).animationName : "",
		};
	});
	expect(animations.dialog).not.toBe("none");
	expect(animations.overlay).not.toBe("none");
	await expectDialogFits(page, "card-dialog");

	await page.locator('[data-testid="card-acknowledge"]').click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expectSettled(page, 0, 4);
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,530 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("Cosmic Dust");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("30 CR");
});

test("Escape Thrusters can be kept and spent from the Black Hole choice", async ({ page }) => {
	await openScenario(
		page,
		scenario({
			decks: {
				"subspace-transmission": { drawPile: ["escape-thrusters"], discardPile: [] },
			},
		}),
	);
	await rollTo(page, [5, 6], 0, 11);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "card-draw");
	await expect(page.locator('[data-testid="card-dialog"]')).toBeVisible();
	await expect(page.locator('[data-testid="card-keep"]')).toBeVisible();
	await expect(page.locator('[data-testid="card-discard"]')).toBeVisible();
	await page.locator('[data-testid="card-keep"]').click();
	await expect(page.locator('[data-testid="card-dialog"]')).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("Escape Thrusters");

	await endTurnTo(page, 1);
	await rollTo(page, [1, 2], 1, 3);
	await passPurchase(page);
	await endTurnTo(page, 0);
	await rollTo(page, [1, 2], 0, 14);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await endTurnTo(page, 1);
	await rollTo(page, [1, 2], 1, 6);
	await passPurchase(page);
	await endTurnTo(page, 0);

	await rollTo(page, [1, 2], 0, 14);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "black-hole-choice");
	const useThruster = page.locator('[data-testid="use-thruster-button"]');
	await expect(useThruster).toBeVisible();
	await expect(useThruster).toContainText("1");
	await useThruster.click();
	await expectSettled(page, 0, 17);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "buy-decision");
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText(
		"burns a held Escape Thruster",
	);
	await passPurchase(page);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
});

test("card fees that exceed credits enter liquidation and settle via mortgage", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			ownership: { 1: { ownerId: 0, level: 0, mortgaged: false } },
			players: { 0: { credits: 20 } },
			decks: { "cosmic-anomaly": { drawPile: ["meteor-shower"], discardPile: [] } },
		}),
	);
	await rollTo(page, [1, 3], 0, 4);
	await expect(page.locator('[data-testid="card-dialog"]')).toBeVisible();
	await page.locator('[data-testid="card-acknowledge"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "liquidation");
	const liquidation = page.locator('[data-testid="liquidation-dialog"]');
	await expect(liquidation).toBeVisible();
	await expect(page.locator('[data-testid="liquidation-debt"]')).toContainText("40 CR");
	await expect(page.locator('[data-testid="liquidation-credits"]')).toContainText("20 CR");
	await page.locator('[data-testid="mortgage-1"]').click();
	await expect(liquidation).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-tile-index="1"]')).toHaveAttribute("data-mortgaged", "true");
	await expect(page.locator('[data-testid="hud"]')).toContainText("10 CR");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("debt cleared");
});

test("Hyperjump relocates the ship and resolves The Moon landing", async ({ page }) => {
	await openScenario(
		page,
		scenario({
			decks: { "cosmic-anomaly": { drawPile: ["hyperjump"], discardPile: [] } },
		}),
	);
	await rollTo(page, [1, 3], 0, 4);
	await expect(page.locator('[data-testid="card-dialog"]')).toBeVisible();
	await expect(page.locator('[data-card-id="hyperjump"]')).toBeVisible();
	await page.locator('[data-testid="card-acknowledge"]').click();
	await expectSettled(page, 0, 27);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "buy-decision");
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,500 CR");
	await passPurchase(page);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
});

test("Turn Limit finalizes on round 20 and rematch preserves roster and modifiers", async ({
	page,
}) => {
	await page.goto("/");
	await page.locator('[data-testid="modifier-quickStart"]').click();
	await page.locator('[data-testid="modifier-turnLimit"]').click();
	await page.locator('[data-testid="modifier-hostileTakeover"]').click();
	await page.locator('[data-testid="player-name-0"]').fill("Nova");
	await page.locator('[data-testid="player-name-1"]').fill("Vega");
	await page.locator('[data-testid="start-game"]').click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	const hud = page.locator('[data-testid="hud"]');
	await expect(hud).toContainText("Quick Start · Turn Limit 20 · Hostile Takeover");
	await expect(page.locator('[data-owner="0"]')).toHaveCount(2);
	await expect(page.locator('[data-owner="1"]')).toHaveCount(2);

	await loadState(
		page,
		scenario({
			modifiers: { quickStart: true, turnLimit: true, hostileTakeover: true },
			players: { 0: { credits: 1500 }, 1: { credits: 9000 } },
			currentPlayerIndex: 1,
			phase: "awaiting-end-turn",
			round: 20,
		}),
	);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(hud).toContainText("Round 20 / 20");
	await expect(hud).toContainText("Quick Start · Turn Limit 20 · Hostile Takeover");
	await page.locator('[data-testid="end-turn-button"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "game-over");
	const victory = page.locator('[data-testid="victory-modal"]');
	await expect(victory).toBeVisible();
	await expect(victory).toContainText("Player 2 Wins");
	await expect(victory).toContainText("Turn limit reached");
	await expect(page.locator('[data-testid="standing-1"]')).toContainText("Victorious");
	await expect(page.locator('[data-testid="standing-1"]')).toContainText("NW");
	await expect(page.locator('[data-testid="standing-0"]')).toContainText("NW");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("Turn Limit reached");

	await page.locator('[data-testid="victory-rematch"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-roll");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-active-player", "0");
	await expect(page.locator(".token-layer")).toHaveAttribute("data-ready", "true");
	await expect(hud).toContainText("Round 1 / 20");
	await expect(hud).toContainText("Nova");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("Vega");
	await expect(hud).toContainText("Quick Start · Turn Limit 20 · Hostile Takeover");
	await expect(page.locator('[data-owner="0"]')).toHaveCount(2);
	await expect(page.locator('[data-owner="1"]')).toHaveCount(2);
});

test("Hostile Takeover offers seizure before rent, handles decline, and skips when unaffordable", async ({
	page,
}) => {
	await openScenario(
		page,
		scenario({
			modifiers: { hostileTakeover: true },
			ownership: { 2: { ownerId: 1, level: 0, mortgaged: false } },
			players: { 0: { credits: 1500 }, 1: { credits: 1500 } },
		}),
	);
	await rollTo(page, [1, 1], 0, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "takeover-decision");
	const dialog = page.locator('[data-testid="takeover-dialog"]');
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText("120 CR");
	await expectDialogFits(page, "takeover-dialog");
	await page.locator('[data-testid="takeover-accept"]').click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-owner", "0");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,380 CR");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1620");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("seized Venus");

	await loadState(
		page,
		scenario({
			modifiers: { hostileTakeover: true },
			ownership: { 2: { ownerId: 1, level: 0, mortgaged: false } },
			players: { 0: { credits: 1500 }, 1: { credits: 1500 } },
		}),
	);
	await rollTo(page, [1, 1], 0, 2);
	await expect(dialog).toBeVisible();
	await page.locator('[data-testid="takeover-decline"]').click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-owner", "1");
	await expect(page.locator('[data-testid="hud"]')).toContainText("1,488 CR");
	await expect(page.locator('[data-roster-player="1"]')).toContainText("1512");
	await expect(page.locator('[data-testid="activity-log"]')).toContainText("paid 12 CR rent");

	await loadState(
		page,
		scenario({
			modifiers: { hostileTakeover: true },
			ownership: { 2: { ownerId: 1, level: 0, mortgaged: false } },
			players: { 0: { credits: 100 }, 1: { credits: 1500 } },
		}),
	);
	await rollTo(page, [1, 1], 0, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('[data-tile-index="2"]')).toHaveAttribute("data-owner", "1");
	await expect(page.locator('[data-testid="hud"]')).toContainText("88 CR");
});
