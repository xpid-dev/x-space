import { expect, type Page, test } from "@playwright/test";
import { BOARD } from "../../src/lib/engine/board";
import { createGame } from "../../src/lib/engine/game";
import { loadState, startGame } from "./helpers";

const errorsByPage = new WeakMap<Page, string[]>();

interface Rect {
	left: number;
	top: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
}

function overlapArea(a: Rect, b: Rect): number {
	const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
	const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
	return width * height;
}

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

async function expectNoHorizontalOverflow(page: Page) {
	const metrics = await page.evaluate(() => ({
		docScroll: document.documentElement.scrollWidth,
		bodyScroll: document.body.scrollWidth,
		innerWidth: window.innerWidth,
	}));
	expect(metrics.docScroll).toBeLessThanOrEqual(metrics.innerWidth + 1);
	expect(metrics.bodyScroll).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function expectTouchTargets(page: Page) {
	const buttons = await page.evaluate(() =>
		Array.from(document.querySelectorAll("button"))
			.filter((button) => {
				const rect = button.getBoundingClientRect();
				return rect.width > 0 && rect.height > 0;
			})
			.map((button) => {
				const rect = button.getBoundingClientRect();
				return {
					label: (button.textContent ?? "").trim().slice(0, 32),
					width: rect.width,
					height: rect.height,
				};
			}),
	);
	expect(buttons.length).toBeGreaterThan(0);
	for (const button of buttons) {
		expect(button.width, `width of ${button.label}`).toBeGreaterThanOrEqual(44);
		expect(button.height, `height of ${button.label}`).toBeGreaterThanOrEqual(44);
	}
}

async function expectRosterLabelsFullyVisible(page: Page) {
	const cards = await page.evaluate(() =>
		Array.from(document.querySelectorAll<HTMLElement>(".roster-preview-item")).map((item) => {
			const name = item.querySelector<HTMLElement>(".preview-name");
			const itemRect = item.getBoundingClientRect();
			const nameRect = name?.getBoundingClientRect();
			return {
				text: name?.textContent?.trim() ?? "",
				clientWidth: name?.clientWidth ?? 0,
				scrollWidth: name?.scrollWidth ?? 0,
				nameWidth: nameRect?.width ?? 0,
				insideItem:
					!!nameRect && nameRect.left >= itemRect.left - 1 && nameRect.right <= itemRect.right + 1,
			};
		}),
	);
	return cards;
}

async function expectLabelsClearOfTokenGrid(page: Page) {
	const metrics = await page.evaluate(() => {
		const rectOf = (el: Element | null): Rect | null => {
			if (!el) return null;
			const r = el.getBoundingClientRect();
			return {
				left: r.left,
				top: r.top,
				right: r.right,
				bottom: r.bottom,
				width: r.width,
				height: r.height,
			};
		};
		const tiles = Array.from(document.querySelectorAll<HTMLElement>("[data-tile-index]")).map(
			(tile) => ({
				index: Number(tile.dataset.tileIndex),
				label: rectOf(tile.querySelector("[data-tile-name]")),
				grid: rectOf(tile.querySelector("[data-token-grid]")),
			}),
		);
		const tokens = Array.from(document.querySelectorAll<HTMLElement>(".ship-token")).map(
			(ship) => ({
				id: Number(ship.dataset.playerId),
				space: Number(ship.dataset.space),
				rect: rectOf(ship),
			}),
		);
		return { tiles, tokens };
	});

	expect(metrics.tiles).toHaveLength(28);
	for (const tile of metrics.tiles) {
		expect(tile.label, `tile ${tile.index} label`).toBeTruthy();
		expect(tile.grid, `tile ${tile.index} token grid`).toBeTruthy();
		if (!tile.label || !tile.grid) continue;
		expect(
			overlapArea(tile.label, tile.grid),
			`tile ${tile.index} label overlaps token grid`,
		).toBeLessThanOrEqual(0.5);
	}
	for (const ship of metrics.tokens) {
		const tile = metrics.tiles.find((candidate) => candidate.index === ship.space);
		expect(tile, `ship ${ship.id} landed on a tile`).toBeTruthy();
		if (!tile?.label || !ship.rect) continue;
		expect(
			overlapArea(tile.label, ship.rect),
			`ship ${ship.id} overlaps label on tile ${ship.space}`,
		).toBeLessThanOrEqual(0.5);
	}
}

test("setup screen fills viewport with readable, touch-friendly controls", async ({ page }) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(page.locator('[data-testid="start-game"]')).toBeVisible();
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page);
	const title = await page.locator("h1").textContent();
	expect((title ?? "").toLowerCase()).toContain("space monopoly");
});

test("setup roster shows full Commander labels for 2–4 commanders without truncation", async ({
	page,
}) => {
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();

	for (const count of [2, 3, 4] as const) {
		await page.locator(`[data-testid="player-count-${count}"]`).click();
		await expect(page.locator(`[data-testid="player-count-${count}"]`)).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		const cards = await expectRosterLabelsFullyVisible(page);
		expect(cards).toHaveLength(count);
		cards.forEach((card, id) => {
			expect(card.text).toBe(`Commander ${id + 1}`);
			expect(card.clientWidth, `name width for ${card.text}`).toBeGreaterThan(0);
			expect(card.scrollWidth, `name overflow for ${card.text}`).toBeLessThanOrEqual(
				card.clientWidth + 1,
			);
			expect(card.nameWidth, `rendered width for ${card.text}`).toBeGreaterThan(0);
			expect(card.insideItem, `${card.text} stays inside its roster card`).toBe(true);
		});
	}
});

test("help section tabs expose all seven labels without clipping", async ({ page }) => {
	await page.goto("/");
	await page.locator('[data-testid="help-button"]').click();
	const help = page.locator('[data-testid="help-screen"]');
	await expect(help).toBeVisible();
	const metrics = await page.evaluate(() => {
		const nav = document.querySelector<HTMLElement>('nav[aria-label="Help sections"]');
		const dialog = document.querySelector<HTMLElement>('[data-testid="help-screen"]');
		if (!nav || !dialog) return null;
		const navRect = nav.getBoundingClientRect();
		const dialogRect = dialog.getBoundingClientRect();
		return {
			navRect: {
				left: navRect.left,
				top: navRect.top,
				right: navRect.right,
				bottom: navRect.bottom,
			},
			navClientWidth: nav.clientWidth,
			navScrollWidth: nav.scrollWidth,
			dialogRect: {
				left: dialogRect.left,
				top: dialogRect.top,
				right: dialogRect.right,
				bottom: dialogRect.bottom,
			},
			chips: Array.from(nav.querySelectorAll<HTMLElement>("a")).map((chip) => {
				const rect = chip.getBoundingClientRect();
				return {
					label: (chip.textContent ?? "").trim(),
					left: rect.left,
					top: rect.top,
					right: rect.right,
					bottom: rect.bottom,
					clientWidth: chip.clientWidth,
					scrollWidth: chip.scrollWidth,
				};
			}),
		};
	});
	expect(metrics).not.toBeNull();
	if (!metrics) return;
	expect(metrics.chips).toHaveLength(7);
	expect(metrics.chips.map((chip) => chip.label)).toEqual([
		"Objective",
		"Turn",
		"Spaces",
		"Economy",
		"Cards",
		"Modifiers",
		"Controls",
	]);
	expect(metrics.navScrollWidth).toBeLessThanOrEqual(metrics.navClientWidth + 1);
	for (const chip of metrics.chips) {
		expect(chip.clientWidth, `${chip.label} chip width`).toBeGreaterThan(0);
		expect(chip.scrollWidth, `${chip.label} label overflow`).toBeLessThanOrEqual(
			chip.clientWidth + 1,
		);
		expect(chip.left, `${chip.label} left`).toBeGreaterThanOrEqual(metrics.navRect.left - 1);
		expect(chip.right, `${chip.label} right`).toBeLessThanOrEqual(metrics.navRect.right + 1);
		expect(chip.top, `${chip.label} top`).toBeGreaterThanOrEqual(metrics.navRect.top - 1);
		expect(chip.bottom, `${chip.label} bottom`).toBeLessThanOrEqual(metrics.navRect.bottom + 1);
		expect(chip.left, `${chip.label} dialog left`).toBeGreaterThanOrEqual(
			metrics.dialogRect.left - 1,
		);
		expect(chip.right, `${chip.label} dialog right`).toBeLessThanOrEqual(
			metrics.dialogRect.right + 1,
		);
	}
});

test("crew roster shows distinguishable commander names alongside credits", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 4);

	for (const count of [4, 3] as const) {
		if (count === 3) {
			const three = createGame(3);
			await loadState(page, {
				...three,
				players: three.players.map((rosterPlayer, index) => ({
					...rosterPlayer,
					name: `Commander ${index + 1}`,
				})),
			});
		}
		const metrics = await page.evaluate(() =>
			Array.from(document.querySelectorAll<HTMLElement>("[data-roster-player]")).map((chip) => {
				const name = chip.querySelector<HTMLElement>(".roster-name");
				const credits = chip.querySelector<HTMLElement>(".roster-credits");
				const chipRect = chip.getBoundingClientRect();
				const nameRect = name?.getBoundingClientRect();
				const creditsRect = credits?.getBoundingClientRect();
				return {
					id: Number(chip.dataset.rosterPlayer),
					name: name?.textContent?.trim() ?? "",
					credits: credits?.textContent?.trim() ?? "",
					nameClientWidth: name?.clientWidth ?? 0,
					nameScrollWidth: name?.scrollWidth ?? 0,
					nameWidth: nameRect?.width ?? 0,
					creditsWidth: creditsRect?.width ?? 0,
					nameInside:
						!!nameRect &&
						nameRect.left >= chipRect.left - 1 &&
						nameRect.right <= chipRect.right + 1,
					creditsInside:
						!!creditsRect &&
						creditsRect.left >= chipRect.left - 1 &&
						creditsRect.right <= chipRect.right + 1,
				};
			}),
		);
		expect(metrics).toHaveLength(count);
		expect(new Set(metrics.map((entry) => entry.name)).size).toBe(count);
		for (const entry of metrics) {
			expect(entry.name).toBe(`Commander ${entry.id + 1}`);
			expect(entry.nameClientWidth, `name width for ${entry.name}`).toBeGreaterThan(0);
			expect(entry.nameScrollWidth, `name overflow for ${entry.name}`).toBeLessThanOrEqual(
				entry.nameClientWidth + 1,
			);
			expect(entry.nameWidth, `rendered width for ${entry.name}`).toBeGreaterThan(0);
			expect(entry.credits).not.toBe("");
			expect(entry.creditsWidth, `credits width for ${entry.name}`).toBeGreaterThan(0);
			expect(entry.nameInside, `${entry.name} stays inside its roster chip`).toBe(true);
			expect(entry.creditsInside, `credits stay inside ${entry.name} chip`).toBe(true);
		}
	}
});

test("tile labels stay clear of the 2x2 token sub-grid and ships", async ({ page }) => {
	await page.goto("/");
	await startGame(page, 4);
	await expectLabelsClearOfTokenGrid(page);

	// Put two ships on Subspace Transmission (space 11) where the second label
	// line previously collided with the top row of tokens on desktop.
	const base = createGame(4);
	const crowded = {
		...base,
		players: base.players.map((player, index) =>
			index < 2 ? { ...player, position: 11 } : player,
		),
	};
	await loadState(page, crowded);
	await expectLabelsClearOfTokenGrid(page);
});

test("board fills viewport, keeps all 28 labels legible, and contains HUD and 2×2 tokens", async ({
	page,
}) => {
	await page.goto("/");
	await expectNoHorizontalOverflow(page);
	await startGame(page, 4);
	await expectNoHorizontalOverflow(page);
	await expectTouchTargets(page);

	const metrics = await page.evaluate(() => {
		const rectOf = (el: Element | null): Rect | null => {
			if (!el) return null;
			const r = el.getBoundingClientRect();
			return {
				left: r.left,
				top: r.top,
				right: r.right,
				bottom: r.bottom,
				width: r.width,
				height: r.height,
			};
		};
		const tiles = Array.from(document.querySelectorAll<HTMLElement>("[data-tile-index]")).map(
			(tile) => {
				const label = tile.querySelector<HTMLElement>("[data-tile-name]");
				const rect = rectOf(tile);
				const labelRect = rectOf(label);
				const style = label ? getComputedStyle(label) : null;
				return {
					index: Number(tile.dataset.tileIndex),
					ariaLabel: tile.getAttribute("aria-label") ?? "",
					text: label?.textContent ?? "",
					rect,
					labelRect,
					fontSize: style ? Number.parseFloat(style.fontSize) : 0,
					scrollWidth: tile.scrollWidth,
					clientWidth: tile.clientWidth,
					scrollHeight: tile.scrollHeight,
					clientHeight: tile.clientHeight,
				};
			},
		);
		const tokens = Array.from(document.querySelectorAll<HTMLElement>(".ship-token")).map(
			(ship) => ({
				id: Number(ship.dataset.playerId),
				space: Number(ship.dataset.space),
				moving: ship.dataset.moving,
				rect: rectOf(ship),
			}),
		);
		return {
			innerWidth: window.innerWidth,
			innerHeight: window.innerHeight,
			header: rectOf(document.querySelector("header")),
			board: rectOf(document.querySelector("[data-board]")),
			anchor: rectOf(document.querySelector(".hud-anchor")),
			hud: rectOf(document.querySelector('[data-testid="hud"]')),
			hudScrollWidth: document.querySelector<HTMLElement>('[data-testid="hud"]')?.scrollWidth ?? 0,
			hudClientWidth: document.querySelector<HTMLElement>('[data-testid="hud"]')?.clientWidth ?? 0,
			hudScrollHeight:
				document.querySelector<HTMLElement>('[data-testid="hud"]')?.scrollHeight ?? 0,
			hudClientHeight:
				document.querySelector<HTMLElement>('[data-testid="hud"]')?.clientHeight ?? 0,
			tiles,
			tokens,
		};
	});

	const { board, header, anchor, hud, tiles, tokens } = metrics;
	expect(board).not.toBeNull();
	expect(header).not.toBeNull();
	expect(anchor).not.toBeNull();
	expect(hud).not.toBeNull();
	if (!board || !header || !anchor || !hud) return;

	// Board fills the remaining viewport; header and board do not overlap.
	expect(board.width).toBeGreaterThanOrEqual(metrics.innerWidth - 24);
	expect(board.height).toBeGreaterThanOrEqual(metrics.innerHeight * 0.8);
	expect(board.top).toBeGreaterThanOrEqual(header.bottom - 1);
	expect(board.bottom).toBeLessThanOrEqual(metrics.innerHeight + 1);
	expect(board.left).toBeGreaterThanOrEqual(-1);
	expect(board.right).toBeLessThanOrEqual(metrics.innerWidth + 1);

	// HUD sits inside its reserved center region and never overlaps tiles.
	expect(hud.left).toBeGreaterThanOrEqual(anchor.left - 1);
	expect(hud.right).toBeLessThanOrEqual(anchor.right + 1);
	expect(hud.top).toBeGreaterThanOrEqual(anchor.top - 1);
	expect(hud.bottom).toBeLessThanOrEqual(anchor.bottom + 1);
	expect(hud.left).toBeGreaterThanOrEqual(board.left - 1);
	expect(hud.right).toBeLessThanOrEqual(board.right + 1);
	expect(hud.top).toBeGreaterThanOrEqual(board.top - 1);
	expect(hud.bottom).toBeLessThanOrEqual(board.bottom + 1);
	expect(metrics.hudScrollWidth).toBeLessThanOrEqual(metrics.hudClientWidth + 1);
	expect(metrics.hudScrollHeight).toBeLessThanOrEqual(metrics.hudClientHeight + 1);

	expect(tiles).toHaveLength(28);
	for (const tile of tiles) {
		const space = BOARD[tile.index];
		expect(space).toBeDefined();
		if (!space || !tile.rect || !tile.labelRect) continue;
		expect(tile.ariaLabel.startsWith(space.name)).toBe(true);
		expect(tile.text.replace(/[\s\u00AD]+/g, "")).toBe(space.name.replace(/\s+/g, ""));
		expect(tile.scrollWidth).toBeLessThanOrEqual(tile.clientWidth + 1);
		expect(tile.scrollHeight).toBeLessThanOrEqual(tile.clientHeight + 1);
		expect(tile.fontSize).toBeGreaterThanOrEqual(8.5);
		expect(tile.labelRect.width).toBeGreaterThan(0);
		expect(tile.labelRect.height).toBeGreaterThan(0);
		expect(tile.labelRect.left).toBeGreaterThanOrEqual(tile.rect.left - 1);
		expect(tile.labelRect.right).toBeLessThanOrEqual(tile.rect.right + 1);
		expect(tile.labelRect.top).toBeGreaterThanOrEqual(tile.rect.top - 1);
		expect(tile.labelRect.bottom).toBeLessThanOrEqual(tile.rect.bottom + 1);
		expect(overlapArea(tile.rect, hud)).toBeLessThanOrEqual(1);
	}

	// Four players share Earth without overlapping in the 2×2 token sub-grid.
	expect(tokens).toHaveLength(4);
	const earth = tiles.find((tile) => tile.index === 0);
	expect(earth?.rect).toBeTruthy();
	for (const ship of tokens) {
		expect(ship.space).toBe(0);
		expect(ship.moving).toBe("false");
		expect(ship.rect).toBeTruthy();
		if (!ship.rect || !earth?.rect) continue;
		expect(ship.rect.left).toBeGreaterThanOrEqual(earth.rect.left - 1);
		expect(ship.rect.right).toBeLessThanOrEqual(earth.rect.right + 1);
		expect(ship.rect.top).toBeGreaterThanOrEqual(earth.rect.top - 1);
		expect(ship.rect.bottom).toBeLessThanOrEqual(earth.rect.bottom + 1);
	}
	for (let i = 0; i < tokens.length; i += 1) {
		for (let j = i + 1; j < tokens.length; j += 1) {
			const a = tokens[i]?.rect;
			const b = tokens[j]?.rect;
			if (!a || !b) continue;
			expect(overlapArea(a, b)).toBeLessThanOrEqual(0.5);
		}
	}
});
