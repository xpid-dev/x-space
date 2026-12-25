import { expect, type Page, test } from "@playwright/test";
import { createGame } from "../../src/lib/engine/game";
import type { GameState, Player } from "../../src/lib/engine/types";
import { endTurnTo, expectSettled, loadState, queueDice, rollTo, startGame } from "./helpers";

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

async function installRafProbe(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const nativeRaf = window.requestAnimationFrame.bind(window);
		const nativeCancel = window.cancelAnimationFrame.bind(window);
		const pending = new Set<number>();
		let requested = 0;
		let cancelled = 0;
		window.requestAnimationFrame = (callback) => {
			requested += 1;
			const id = nativeRaf((time) => {
				pending.delete(id);
				callback(time);
			});
			pending.add(id);
			return id;
		};
		window.cancelAnimationFrame = (id) => {
			cancelled += 1;
			pending.delete(id);
			nativeCancel(id);
		};
		const probe = {
			pendingCount: () => pending.size,
			requestedCount: () => requested,
			cancelledCount: () => cancelled,
		};
		(window as unknown as { __rafProbe?: typeof probe }).__rafProbe = probe;
	});
}

async function rafPending(page: Page): Promise<number> {
	return page.evaluate(() => {
		const probe = (window as unknown as { __rafProbe?: { pendingCount(): number } }).__rafProbe;
		return probe?.pendingCount() ?? -1;
	});
}

async function ensureGraphicsMode(page: Page, mode: "classic" | "enhanced"): Promise<void> {
	const board = page.locator("[data-board]");
	const current = await board.getAttribute("data-graphics-mode");
	if (current === mode) return;
	const toggle = page.locator('[data-testid="graphics-toggle"]');
	await expect(toggle).toBeEnabled();
	await toggle.click();
	await expect(board).toHaveAttribute("data-graphics-mode", mode);
}

function scenarioWithPlayer(position: number, phase: GameState["phase"]): GameState {
	const base = createGame(2);
	const moved: Partial<Player> = { position };
	return {
		...base,
		phase,
		players: base.players.map((player, index) => (index === 0 ? { ...player, ...moved } : player)),
	};
}

async function expectHeaderNoCollision(page: Page): Promise<void> {
	const metrics = await page.evaluate(() => {
		const rectOf = (el: Element | null) => {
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
		const header = document.querySelector<HTMLElement>(".game-header");
		const brand = document.querySelector<HTMLElement>(".brand-lockup");
		const title = document.querySelector<HTMLElement>(".brand-title");
		const actions = Array.from(document.querySelectorAll<HTMLElement>(".header-actions button"))
			.filter((button) => {
				const r = button.getBoundingClientRect();
				return r.width > 0 && r.height > 0;
			})
			.map((button) => ({
				label: (button.textContent ?? button.getAttribute("aria-label") ?? "").trim(),
				rect: rectOf(button),
			}));
		return {
			header: rectOf(header),
			brand: rectOf(brand),
			title: title
				? {
						rect: rectOf(title),
						clientWidth: title.clientWidth,
						scrollWidth: title.scrollWidth,
					}
				: null,
			actions,
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth,
		};
	});
	expect(metrics.header).not.toBeNull();
	expect(metrics.brand).not.toBeNull();
	expect(metrics.title).not.toBeNull();
	if (!metrics.header || !metrics.brand || !metrics.title) return;
	expect(metrics.actions.length).toBeGreaterThanOrEqual(4);
	expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
	expect(metrics.title.clientWidth).toBeGreaterThan(0);
	expect(metrics.title.scrollWidth).toBeLessThanOrEqual(metrics.title.clientWidth + 1);
	const firstAction = metrics.actions[0]?.rect;
	expect(firstAction).toBeTruthy();
	if (firstAction) {
		expect(metrics.brand.right).toBeLessThanOrEqual(firstAction.left + 1);
		expect(metrics.brand.left).toBeGreaterThanOrEqual(metrics.header.left - 1);
	}
	for (const action of metrics.actions) {
		expect(action.rect, action.label).toBeTruthy();
		if (!action.rect) continue;
		expect(action.rect.width, `width of ${action.label}`).toBeGreaterThanOrEqual(44);
		expect(action.rect.height, `height of ${action.label}`).toBeGreaterThanOrEqual(44);
		expect(action.rect.left, `left of ${action.label}`).toBeGreaterThanOrEqual(
			metrics.header.left - 1,
		);
		expect(action.rect.right, `right of ${action.label}`).toBeLessThanOrEqual(
			metrics.header.right + 1,
		);
		expect(action.rect.top, `top of ${action.label}`).toBeGreaterThanOrEqual(
			metrics.header.top - 1,
		);
		expect(action.rect.bottom, `bottom of ${action.label}`).toBeLessThanOrEqual(
			metrics.header.bottom + 1,
		);
		const overlapWidth = Math.max(
			0,
			Math.min(metrics.brand.right, action.rect.right) -
				Math.max(metrics.brand.left, action.rect.left),
		);
		const overlapHeight = Math.max(
			0,
			Math.min(metrics.brand.bottom, action.rect.bottom) -
				Math.max(metrics.brand.top, action.rect.top),
		);
		expect(overlapWidth * overlapHeight, `${action.label} overlaps brand`).toBeLessThanOrEqual(0.5);
	}
}

test("prefers-reduced-motion defaults to Classic HUD, disables enhanced mode, and clears live", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.setItem("x-space:graphics", "enhanced");
	});
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	const setupToggle = page.locator('[data-testid="graphics-toggle"]');
	await expect(setupToggle).toBeDisabled();
	await expect(setupToggle).toHaveAttribute("aria-pressed", "false");
	await expect(setupToggle).toHaveAttribute("data-graphics-mode", "classic");

	await startGame(page, 2);
	const board = page.locator("[data-board]");
	await expect(board).toHaveAttribute("data-graphics-mode", "classic");
	await expect(page.locator('[data-testid="graphics-toggle"]')).toBeDisabled();
	await expect(page.locator('[data-testid="space-backdrop"]')).toHaveCount(0);

	await queueDice(page, [[3, 4]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 0, 21);
	const settled = await page.evaluate(() => {
		const el = document.querySelector<HTMLElement>('[data-player-id="0"]');
		return {
			animations: el?.getAnimations().length ?? -1,
			effects: document.querySelectorAll("[data-effect]").length,
			backdrop: document.querySelectorAll('[data-testid="space-backdrop"]').length,
		};
	});
	expect(settled).toEqual({ animations: 0, effects: 0, backdrop: 0 });

	await page.emulateMedia({ reducedMotion: "no-preference" });
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(page.locator('[data-testid="graphics-toggle"]')).toBeEnabled();
	await expect(page.locator('[data-testid="space-backdrop"]')).toBeVisible();
});

test("mid-game Graphics Mode toggle preserves state and persists without header collisions", async ({
	page,
}) => {
	await page.goto("/");
	await startGame(page, 2);
	await expectHeaderNoCollision(page);
	await ensureGraphicsMode(page, "classic");

	await rollTo(page, [1, 2], 0, 3);
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await page.locator('[data-testid="buy-buy"]').click();
	await expect(page.locator('[data-testid="buy-dialog"]')).toHaveCount(0);
	await endTurnTo(page, 1);

	const board = page.locator("[data-board]");
	const snapshot = async () => ({
		phase: await board.getAttribute("data-phase"),
		active: await board.getAttribute("data-active-player"),
		space: await page.locator('[data-player-id="0"]').getAttribute("data-space"),
		roster: await page.locator('[data-roster-player="0"]').textContent(),
		logLines: await page.locator(".log-line").count(),
		owners: await page.locator('[data-owner="0"]').count(),
	});
	const before = await snapshot();
	expect(before.owners).toBe(1);

	await page.locator('[data-testid="graphics-toggle"]').click();
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(page.locator('[data-testid="space-backdrop"]')).toBeVisible();
	expect(await snapshot()).toEqual(before);
	expect(await page.evaluate(() => localStorage.getItem("x-space:graphics"))).toBe("enhanced");

	await page.locator('[data-testid="graphics-toggle"]').click();
	await expect(board).toHaveAttribute("data-graphics-mode", "classic");
	await expect(page.locator('[data-testid="space-backdrop"]')).toHaveCount(0);
	expect(await snapshot()).toEqual(before);

	await page.locator('[data-testid="graphics-toggle"]').click();
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(page.locator('[data-testid="space-backdrop"]')).toBeVisible();
	expect(await snapshot()).toEqual(before);

	await page.reload();
	await expect(page.locator('[data-testid="resume-prompt"]')).toBeVisible();
	await page.locator('[data-testid="resume-game"]').click();
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(page.locator('[data-testid="space-backdrop"]')).toBeVisible();
	expect(await snapshot()).toEqual(before);
	await expectHeaderNoCollision(page);
});

test("backdrop pauses on visibilitychange and cancels every rAF loop on toggle/new game", async ({
	page,
}) => {
	await installRafProbe(page);
	await page.goto("/");
	await startGame(page, 2);
	await ensureGraphicsMode(page, "enhanced");
	const backdrop = page.locator('[data-testid="space-backdrop"]');
	await expect(backdrop).toBeVisible();
	await expect.poll(() => rafPending(page)).toBeGreaterThan(0);

	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			get: () => "hidden",
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(backdrop).toHaveAttribute("data-paused", "true");
	await expect.poll(() => rafPending(page)).toBe(0);

	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
		Object.defineProperty(document, "visibilityState", {
			configurable: true,
			get: () => "visible",
		});
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(backdrop).toHaveAttribute("data-paused", "false");
	await expect.poll(() => rafPending(page)).toBeGreaterThan(0);

	await page.locator('[data-testid="graphics-toggle"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-graphics-mode", "classic");
	await expect(backdrop).toHaveCount(0);
	await expect.poll(() => rafPending(page)).toBe(0);

	await page.locator('[data-testid="graphics-toggle"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(backdrop).toBeVisible();
	await expect.poll(() => rafPending(page)).toBeGreaterThan(0);

	await page.locator('[data-testid="new-game-button"]').click();
	await expect(page.locator('[data-screen="setup"]')).toBeVisible();
	await expect(backdrop).toHaveCount(0);
	await expect.poll(() => rafPending(page)).toBe(0);
});

test("enhanced mode stages Wormhole Warp, Black Hole vortex/burst, and Earth Flyby; classic emits none", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.setItem("x-space:graphics", "enhanced");
	});
	await page.goto("/");
	await startGame(page, 2);
	const board = page.locator("[data-board]");
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");

	// Wormhole Warp 7 → 21 with enhanced trail + self-cleaning flash.
	await queueDice(page, [[3, 4]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator('[data-effect="wormhole-warp"]')).toBeAttached();
	await expect
		.poll(() =>
			page.evaluate(
				() => document.querySelector('[data-effect="wormhole-warp"]')?.getAnimations().length ?? 0,
			),
		)
		.toBeGreaterThan(0);
	await expect.poll(() => page.locator(".ship-trail").count()).toBeGreaterThan(0);
	await expectSettled(page, 0, 21);
	await expect(page.locator(".ship-trail")).toHaveCount(0);
	await expect(page.locator('[data-effect="wormhole-warp"]')).toHaveCount(0);

	// Earth Flyby badge when crossing Earth.
	await loadState(page, scenarioWithPlayer(26, "awaiting-roll"));
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");
	await queueDice(page, [[1, 3]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 0, 2);
	const badge = page.locator('[data-effect="earth-flyby"]');
	await expect(badge).toBeAttached();
	await expect(page.locator('[data-testid="earth-flyby-badge"]')).toContainText("+200 CR");
	await expect(badge).toHaveCount(0);

	// Black Hole trap: burst cue + persistent vortex through stay and mode toggles.
	await loadState(page, scenarioWithPlayer(11, "awaiting-roll"));
	await ensureGraphicsMode(page, "enhanced");
	await queueDice(page, [[1, 2]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 0, 14);
	await expect(page.locator('[data-effect="black-hole-pull"]')).toBeAttached();
	await expect(page.locator('[data-testid="black-hole-vortex"]')).toBeVisible();
	await expect(page.locator('[data-effect="black-hole-pull"]')).toHaveCount(0);
	await expect(board).toHaveAttribute("data-phase", "awaiting-end-turn");

	await page.locator('[data-testid="graphics-toggle"]').click();
	await expect(board).toHaveAttribute("data-graphics-mode", "classic");
	await expect(page.locator('[data-testid="black-hole-vortex"]')).toHaveCount(0);
	await page.locator('[data-testid="graphics-toggle"]').click();
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(page.locator('[data-testid="black-hole-vortex"]')).toBeVisible();

	// Trapped decision state with lastMove null still shows the persistent vortex.
	const trappedBase = createGame(2);
	const trappedChoice: GameState = {
		...trappedBase,
		phase: "black-hole-choice",
		lastRoll: [1, 2],
		pendingRoll: [1, 2],
		players: trappedBase.players.map((player, index) =>
			index === 0 ? { ...player, position: 14, inBlackHole: true, blackHoleTurns: 1 } : player,
		),
	};
	await loadState(page, trappedChoice);
	await expect(page.locator('[data-testid="black-hole-vortex"]')).toBeVisible();
	await page.locator('[data-testid="stay-button"]').click();
	await expect(board).toHaveAttribute("data-phase", "awaiting-end-turn");
	await expect(page.locator('[data-testid="black-hole-vortex"]')).toBeVisible();

	// Classic HUD movement keeps baseline motion and emits zero enhanced effects.
	await loadState(page, scenarioWithPlayer(0, "awaiting-roll"));
	await ensureGraphicsMode(page, "classic");
	await queueDice(page, [[3, 4]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expect(page.locator("[data-effect]")).toHaveCount(0);
	await expect(page.locator(".ship-trail")).toHaveCount(0);
	await expectSettled(page, 0, 21);
	await expect(page.locator("[data-effect]")).toHaveCount(0);
});

test("Earth Flyby badge stays visible above the modal scrim when landing opens a property dialog", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.setItem("x-space:graphics", "enhanced");
	});
	await page.goto("/");
	await startGame(page, 2);
	const board = page.locator("[data-board]");
	await expect(board).toHaveAttribute("data-graphics-mode", "enhanced");

	await loadState(page, scenarioWithPlayer(26, "awaiting-roll"));
	await queueDice(page, [[1, 3]]);
	await page.locator('[data-testid="roll-button"]').click();
	await expectSettled(page, 0, 2);
	await expect(page.locator('[data-testid="buy-dialog"]')).toBeVisible();
	await expect(page.locator('[data-effect="earth-flyby"]')).toBeAttached();

	const evidence = await page.evaluate(() => {
		const effect = document.querySelector<HTMLElement>('[data-effect="earth-flyby"]');
		const badge = document.querySelector<HTMLElement>('[data-testid="earth-flyby-badge"]');
		const overlay = document.querySelector<HTMLElement>(".action-overlay");
		const dialog = document.querySelector<HTMLElement>('[data-testid="buy-dialog"]');
		const layer = effect?.closest<HTMLElement>(".effect-cue-layer");
		if (!effect || !badge || !overlay || !dialog || !layer) return null;
		const animation = effect.getAnimations()[0];
		if (animation) {
			animation.pause();
			animation.currentTime = 650;
		}
		const rect = badge.getBoundingClientRect();
		const previousPointerEvents = badge.style.pointerEvents;
		badge.style.pointerEvents = "auto";
		const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
		badge.style.pointerEvents = previousPointerEvents;
		return {
			hasAnimation: Boolean(animation),
			opacity: Number(getComputedStyle(effect).opacity),
			hitIsBadge: hit === badge || badge.contains(hit),
			layerZ: Number(getComputedStyle(layer).zIndex),
			overlayZ: Number(getComputedStyle(overlay).zIndex),
			dialogVisible: dialog.getBoundingClientRect().width > 0,
			portaled: layer.parentElement === document.body,
			rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
			viewport: { width: window.innerWidth, height: window.innerHeight },
		};
	});
	expect(evidence).not.toBeNull();
	if (!evidence) return;
	expect(evidence.hasAnimation).toBe(true);
	expect(evidence.dialogVisible).toBe(true);
	expect(evidence.portaled).toBe(true);
	expect(evidence.layerZ).toBeGreaterThan(evidence.overlayZ);
	expect(evidence.opacity).toBeGreaterThan(0.5);
	expect(evidence.hitIsBadge).toBe(true);
	expect(evidence.rect.left).toBeGreaterThanOrEqual(0);
	expect(evidence.rect.top).toBeGreaterThanOrEqual(0);
	expect(evidence.rect.right).toBeLessThanOrEqual(evidence.viewport.width + 1);
	expect(evidence.rect.bottom).toBeLessThanOrEqual(evidence.viewport.height + 1);
});
