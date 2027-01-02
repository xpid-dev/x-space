import { expect, type Page, test } from "@playwright/test";
import { passPurchase } from "../../src/lib/engine/economy";
import { createGame } from "../../src/lib/engine/game";
import { offerTrade } from "../../src/lib/engine/trading";
import type { GameState, Holding, PurchasableIndex } from "../../src/lib/engine/types";

const runtimeErrors = new WeakMap<Page, string[]>();

function give(state: GameState, index: PurchasableIndex, ownerId: number): GameState {
	const holding: Holding =
		index === 3 || index === 10 || index === 17 || index === 24
			? { status: "owned", ownerId, kind: "galaxy", mortgaged: false }
			: { status: "owned", ownerId, kind: "property", tier: 0, mortgaged: false };
	return { ...state, holdings: { ...state.holdings, [index]: holding } };
}

function at(state: GameState, position: 2 | 4 | 14): GameState {
	return {
		...state,
		players: state.players.map((player) => (player.id === 0 ? { ...player, position } : player)),
	};
}

function cardState(): GameState {
	const state = createGame(2, undefined, () => 0.5);
	const cardId = "anomaly-solar-flare";
	return {
		...at(state, 4),
		phase: "card",
		resolution: { kind: "card", playerId: 0, cardId, deck: "anomaly" },
		decks: {
			...state.decks,
			anomaly: {
				draw: state.decks.anomaly.draw.filter((id) => id !== cardId),
				discard: state.decks.anomaly.discard.filter((id) => id !== cardId),
			},
		},
	};
}

function victoryState(): GameState {
	const state = createGame(2, undefined, () => 0.5);
	return {
		...state,
		players: state.players.map((player) =>
			player.id === 1 ? { ...player, active: false, bankrupt: true } : player,
		),
		phase: "victory",
		resolution: { kind: "victory", winnerId: 0, reason: "elimination" },
	};
}

function auctionState(): GameState {
	const base = createGame(3, undefined, () => 0.5);
	return passPurchase({
		...base,
		players: base.players.map((player) => (player.id === 0 ? { ...player, position: 2 } : player)),
		phase: "purchase",
		resolution: { kind: "purchase", playerId: 0, space: 2 },
	}).state;
}

function tradeState(): GameState {
	const base = give(
		give(
			createGame(2, undefined, () => 0.5),
			1,
			0,
		),
		2,
		1,
	);
	return offerTrade(base, 1, [{ kind: "credits", amount: 100 }], [{ kind: "sector", space: 2 }])
		.state;
}

async function loadState(page: Page, state: GameState): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.locator(".setup-screen")).toBeVisible();
	await page.evaluate((fixture) => {
		const api = window.__spaceMonopolyE2E;
		if (!api) throw new Error("E2E game seam is not installed");
		api.loadGame(fixture);
	}, state);
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

async function expectSurface(page: Page, selector: string): Promise<void> {
	const surface = page.locator(selector);
	await expect(surface).toBeVisible();
	const audit = await page.evaluate((rootSelector) => {
		const root = document.querySelector(rootSelector);
		const small: string[] = [];
		const clipped: string[] = [];
		const overlap: string[] = [];
		if (!root) return { overflow: true, small, clipped, overlap };
		const visible = (element: HTMLElement): boolean => {
			if (element.classList.contains("sr-only") || element.closest(".sr-only")) return false;
			const rect = element.getBoundingClientRect();
			const style = getComputedStyle(element);
			return (
				rect.width > 0 &&
				rect.height > 0 &&
				style.visibility !== "hidden" &&
				style.display !== "none"
			);
		};
		const label = (element: HTMLElement): string =>
			element.textContent?.trim().slice(0, 60) ||
			element.getAttribute("aria-label") ||
			element.tagName;
		const touch = navigator.maxTouchPoints > 0 || window.innerWidth <= 640;
		const controls = [
			...root.querySelectorAll<HTMLElement>("button, a, input, select, textarea, [role='button']"),
		].filter(visible);
		if (touch) {
			for (const control of controls) {
				const rect = control.getBoundingClientRect();
				if (rect.width < 44 || rect.height < 44)
					small.push(`${label(control)} ${rect.width}x${rect.height}`);
			}
		}
		for (let first = 0; first < controls.length; first += 1) {
			for (let second = first + 1; second < controls.length; second += 1) {
				const firstControl = controls[first];
				const secondControl = controls[second];
				if (!firstControl || !secondControl) continue;
				const a = firstControl.getBoundingClientRect();
				const b = secondControl.getBoundingClientRect();
				const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
				const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
				if (width > 1 && height > 1)
					overlap.push(`${label(firstControl)} / ${label(secondControl)}`);
			}
		}
		const textElements = [
			...root.querySelectorAll<HTMLElement>(
				"h1, h2, h3, h4, p, span, strong, b, td, th, button, a, label",
			),
		].filter(visible);
		for (const element of textElements) {
			const hasText = [...element.childNodes].some(
				(node) => node.nodeType === Node.TEXT_NODE && Boolean(node.textContent?.trim()),
			);
			if (!hasText) continue;
			let ancestor: Element | null = element;
			while (ancestor && ancestor !== root.parentElement) {
				const style = getComputedStyle(ancestor);
				if (style.display === "contents") {
					ancestor = ancestor.parentElement;
					continue;
				}
				if (
					style.overflowX === "hidden" ||
					style.overflowX === "clip" ||
					style.overflowY === "hidden" ||
					style.overflowY === "clip"
				) {
					const range = document.createRange();
					range.selectNodeContents(element);
					const text = range.getBoundingClientRect();
					const box = ancestor.getBoundingClientRect();
					if (
						text.left < box.left - 1 ||
						text.right > box.right + 1 ||
						text.top < box.top - 1 ||
						text.bottom > box.bottom + 1
					)
						clipped.push(label(element));
					range.detach();
					break;
				}
				ancestor = ancestor.parentElement;
			}
		}
		return {
			overflow: document.documentElement.scrollWidth > window.innerWidth,
			small,
			clipped,
			overlap,
		};
	}, selector);
	expect(audit.overflow).toBe(false);
	expect(audit.small).toEqual([]);
	expect(audit.clipped).toEqual([]);
	expect(audit.overlap).toEqual([]);
}

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	runtimeErrors.set(page, errors);
	page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(`console.error: ${message.text()}`);
	});
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.addInitScript(() => localStorage.setItem("space-monopoly.graphics", '"classic"'));
});

test.afterEach(async ({ page }) => {
	expect(runtimeErrors.get(page) ?? []).toEqual([]);
});

test("Setup fits the responsive viewport", async ({ page }) => {
	await page.goto("/?e2e=1");
	await expectSurface(page, ".setup-screen");
});

test("Help fits the responsive viewport", async ({ page }) => {
	await page.goto("/?e2e=1");
	await page.getByRole("button", { name: "FLIGHT MANUAL", exact: true }).click();
	await expectSurface(page, "[data-help-screen]");
});

test("Board and Property Inspector fit the responsive viewport", async ({ page }) => {
	await loadState(
		page,
		createGame(2, undefined, () => 0.5),
	);
	await expectSurface(page, '[data-board="tactical"]');
	if (page.viewportSize()?.width === 390) {
		const telemetry = await page.locator(".space-tile").evaluateAll((tiles) =>
			tiles.map((tile) => ({
				name: Number.parseFloat(getComputedStyle(tile.querySelector("h3") ?? tile).fontSize),
				readout: Number.parseFloat(
					getComputedStyle(tile.querySelector(".tile-readout") ?? tile).fontSize,
				),
			})),
		);
		expect(telemetry.every((tile) => tile.name >= 12 && tile.readout >= 10)).toBe(true);
	}
	await page.locator('[data-inspector-trigger="2"]').click();
	await expectSurface(page, '[data-inspector-content="2"]');
});

test("Long callsigns remain readable in fleet and owned-inspector surfaces", async ({ page }) => {
	const base = createGame(2, undefined, () => 0.5);
	const state = give(
		{
			...base,
			players: base.players.map((player) =>
				player.id === 0 ? { ...player, name: "A".repeat(32) } : player,
			),
		},
		1,
		0,
	);
	await loadState(page, state);
	await expect(page.locator("[data-turn-handoff]")).toHaveCount(0);
	await expectSurface(page, '[data-board="tactical"]');
	await expectSurface(page, "[data-command-deck]");
	const commander = await page.locator(".commander-row").evaluate((row) => {
		const name = row.querySelector<HTMLElement>(".commander-copy h2");
		const credits = row.querySelector<HTMLElement>(".credit-readout");
		if (!name || !credits) throw new Error("Commander telemetry is missing");
		const range = document.createRange();
		range.selectNodeContents(name);
		const text = range.getBoundingClientRect();
		const credit = credits.getBoundingClientRect();
		const overlap =
			Math.min(text.right, credit.right) - Math.max(text.left, credit.left) > 1 &&
			Math.min(text.bottom, credit.bottom) - Math.max(text.top, credit.top) > 1;
		return {
			overlap,
			nameOverflow: name.scrollWidth > name.clientWidth + 1,
			creditOverflow: credits.scrollWidth > credits.clientWidth + 1,
		};
	});
	expect(commander).toEqual({ overlap: false, nameOverflow: false, creditOverflow: false });
	await page.locator('[data-inspector-trigger="1"]').click();
	await expectSurface(page, '[data-inspector-content="1"]');
});

const surfaces: Array<{ name: string; selector: string; state: () => GameState }> = [
	{
		name: "Buy",
		selector: '[data-action-dialog][data-resolution="purchase"]',
		state: () => ({
			...at(
				createGame(2, undefined, () => 0.5),
				2,
			),
			phase: "purchase",
			resolution: { kind: "purchase", playerId: 0, space: 2 },
		}),
	},
	{
		name: "Upgrade",
		selector: '[data-action-dialog][data-resolution="upgrade"]',
		state: () => ({
			...at(
				give(
					createGame(2, undefined, () => 0.5),
					2,
					0,
				),
				2,
			),
			phase: "upgrade",
			resolution: { kind: "upgrade", playerId: 0, space: 2 },
		}),
	},
	{
		name: "Card",
		selector: '[data-action-dialog][data-resolution="card"]',
		state: cardState,
	},
	{
		name: "Auction",
		selector: '[data-action-dialog][data-resolution="auction"]',
		state: auctionState,
	},
	{ name: "Trade", selector: '[data-action-dialog][data-resolution="trade"]', state: tradeState },
	{
		name: "Liquidation",
		selector: '[data-action-dialog][data-resolution="liquidation"]',
		state: () => ({
			...at(
				createGame(2, undefined, () => 0.5),
				14,
			),
			phase: "liquidation",
			resolution: {
				kind: "liquidation",
				debtorId: 0,
				creditorId: null,
				space: 14,
				amount: 50,
				reason: "fee",
			},
		}),
	},
	{
		name: "Victory",
		selector: '[data-action-dialog][data-resolution="victory"]',
		state: victoryState,
	},
];

for (const surface of surfaces) {
	test(`${surface.name} fits the responsive viewport`, async ({ page }) => {
		await loadState(page, surface.state());
		await expectSurface(page, surface.selector);
	});
}
