import { expect, type Page, test } from "@playwright/test";
import { WARP_MS } from "../../src/lib/components/game/choreography";
import type { Dice } from "../../src/lib/engine/types";
import type { E2EScenario } from "../../src/lib/test-hooks";

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function launchFromSetup(page: Page): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "settled");
}

async function prepare(
	page: Page,
	scenario: E2EScenario,
	dice: Dice,
	initialPosition: number,
): Promise<void> {
	await page.evaluate(
		({ scenario: nextScenario, dice: nextDice }) => {
			const hook = window.__SPACE_MONOPOLY_E2E__;
			if (!hook) throw new Error("E2E hook was not installed");
			hook.setScenario(nextScenario);
			hook.setNextDice(nextDice);
		},
		{ scenario, dice },
	);
	const token = page.locator('[data-board] [data-dock-player="0"] [data-player-id="0"]');
	await expect(token).toHaveAttribute("data-position", String(initialPosition));
	await expect(token).toHaveAttribute("data-settled", "true");
}

async function rollAndSettle(page: Page): Promise<void> {
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "settled");
	await expect(
		page.locator('[data-board] [data-dock-player="0"] [data-player-id="0"]'),
	).toHaveAttribute("data-settled", "true");
}

async function expectSettledPosition(page: Page, position: number): Promise<void> {
	const token = page.locator('[data-board] [data-dock-player="0"] [data-player-id="0"]');
	await expect(token).toHaveAttribute("data-position", String(position));
	await expect(token).toHaveAttribute("data-settled", "true");
}

test("wrap-around movement crosses Earth and pays the mission grant", async ({ page }) => {
	const errors = collectErrors(page);
	await launchFromSetup(page);
	await prepare(page, "wrap", [2, 2], 26);
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-board] [data-effect="earth"]')).toBeVisible();
	await expect(page.locator("[data-board] .earth-badge")).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "settled");
	await expectSettledPosition(page, 2);
	const state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.players[0]?.credits).toBe(1700);
	expect(state?.lastMovement?.earthGrant).toBe(200);
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps to Beta without recursive movement", async ({ page }) => {
	const errors = collectErrors(page);
	await launchFromSetup(page);
	await prepare(page, "wormhole-alpha", [1, 1], 5);
	await rollAndSettle(page);
	await expectSettledPosition(page, 21);
	const state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.players[0]?.position).toBe(21);
	expect(state?.lastMovement?.warp?.from).toBe(7);
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps to Alpha and collects Earth once", async ({ page }) => {
	const errors = collectErrors(page);
	await launchFromSetup(page);
	await prepare(page, "wormhole-beta", [1, 1], 19);
	await rollAndSettle(page);
	await expectSettledPosition(page, 7);
	const state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.players[0]?.credits).toBe(1700);
	expect(state?.lastMovement?.earthGrant).toBe(200);
	expect(state?.lastMovement?.warp?.to).toBe(7);
	expect(errors).toEqual([]);
});

test("Black Hole capture and paid escape settle at canonical positions", async ({ page }) => {
	const errors = collectErrors(page);
	await launchFromSetup(page);
	await prepare(page, "black-hole", [1, 1], 12);
	await rollAndSettle(page);
	await expectSettledPosition(page, 14);
	const capturedToken = page.locator('[data-board] [data-dock-player="0"] [data-player-id="0"]');
	await expect(capturedToken).toHaveAttribute("data-captured", "true");
	await expect(capturedToken).toHaveClass(/captured/);
	let state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.players[0]?.inBlackHole).toBe(true);
	expect(state?.phase).toBe("awaiting-end-turn");

	await prepare(page, "black-hole-choice", [1, 2], 14);
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "active");
	await expect(capturedToken).toHaveAttribute("data-captured", "true");
	await expect(capturedToken.locator(".ship-art")).toHaveClass(/trapped/);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "settled");
	await expect(capturedToken).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-action="pay-escape"]')).toBeVisible();
	state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.phase).toBe("black-hole-choice");
	await page.locator('[data-action="pay-escape"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "settled");
	await expectSettledPosition(page, 17);
	state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.players[0]?.credits).toBe(1450);
	expect(state?.players[0]?.inBlackHole).toBe(false);
	expect(errors).toEqual([]);
});

test("settled dice cubes show the matching 3 and 4 faces", async ({ page }) => {
	const errors = collectErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launchFromSetup(page);
	for (const value of [3, 4] as const) {
		await prepare(page, "rotation", [value, 1], 0);
		await rollAndSettle(page);
		const die = page.locator("[data-board] .die-cube").nth(0);
		await expect(die).toHaveAttribute("data-value", String(value));
		await expect(die).toHaveAttribute(
			"data-rest-transform",
			value === 3 ? /rotateY\(-90deg\)/ : /rotateY\(90deg\)/,
		);
	}
	expect(errors).toEqual([]);
});

test("wormhole flight records the complete across-board path and exit shockwave", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await launchFromSetup(page);
	await prepare(page, "wormhole-alpha", [1, 1], 5);
	const trace = page.evaluate(
		() =>
			new Promise<
				Array<{
					position: string | null;
					effect: string | null;
					phase: string | null;
					artIdentity: number | null;
					motionDuration: number | null;
				}>
			>((resolve) => {
				const board = document.querySelector("[data-board]");
				if (!board) throw new Error("Board was not mounted");
				const events: Array<{
					position: string | null;
					effect: string | null;
					phase: string | null;
					artIdentity: number | null;
					motionDuration: number | null;
				}> = [];
				const artIdentities = new WeakMap<Element, number>();
				let nextArtIdentity = 0;
				let sawActive = false;
				const record = () => {
					const token = board.querySelector('[data-dock-player="0"] [data-player-id="0"]');
					const art = token?.querySelector(".ship-art") ?? null;
					let artIdentity: number | null = null;
					if (art) {
						if (!artIdentities.has(art)) artIdentities.set(art, ++nextArtIdentity);
						artIdentity = artIdentities.get(art) ?? null;
					}
					const motion = token?.parentElement?.getAnimations()[0];
					const duration =
						motion?.effect instanceof KeyframeEffect ? motion.effect.getTiming().duration : null;
					const motionDuration = Number.isFinite(duration) ? Number(duration) : null;
					events.push({
						position: token?.getAttribute("data-position") ?? null,
						effect: board.getAttribute("data-effect"),
						phase: board.getAttribute("data-effect-phase"),
						artIdentity,
						motionDuration,
					});
				};
				const observer = new MutationObserver(record);
				observer.observe(board, {
					attributes: true,
					childList: true,
					subtree: true,
					attributeFilter: [
						"data-position",
						"data-effect",
						"data-effect-phase",
						"data-choreography",
					],
				});
				const finish = () => {
					const choreography = board.getAttribute("data-choreography");
					if (choreography === "active") sawActive = true;
					if (sawActive && choreography === "settled") {
						observer.disconnect();
						resolve(events);
						return;
					}
					requestAnimationFrame(finish);
				};
				record();
				finish();
			}),
	);
	await rollAndSettle(page);
	const events = await trace;
	const positions = events.map((event) => event.position);
	for (let position = 8; position <= 21; position += 1) {
		expect(positions).toContain(String(position));
	}
	const warpEvents = events.filter((event) => event.effect === "warp");
	expect(warpEvents.length).toBeGreaterThan(0);
	const warpArtIdentity = warpEvents[0]?.artIdentity;
	expect(warpArtIdentity).not.toBeNull();
	expect(warpEvents.every((event) => event.artIdentity === warpArtIdentity)).toBe(true);
	expect(warpEvents.every((event) => event.motionDuration === WARP_MS)).toBe(true);
	expect(events.some((event) => event.phase === "exit")).toBe(true);
	expect(errors).toEqual([]);
});

test("rapid End Turn input cannot roll or advance the next player twice", async ({ page }) => {
	const errors = collectErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launchFromSetup(page);
	await prepare(page, "rotation", [1, 1], 0);
	await rollAndSettle(page);
	await page.evaluate(() => {
		const button = document.querySelector('[data-action="end-turn"]');
		if (!(button instanceof HTMLButtonElement)) throw new Error("End Turn was not mounted");
		button.click();
		button.click();
	});
	let state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.currentPlayerIndex).toBe(1);
	expect(state?.players[1]?.position).toBe(0);
	await expect(page.locator('[data-action="roll"]')).toBeEnabled();
	await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.setNextDice([1, 1]));
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "settled");
	state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.currentPlayerIndex).toBe(1);
	expect(state?.players[1]?.position).toBe(2);
	expect(errors).toEqual([]);
});

test("dice total and destination stay hidden until their staged beats", async ({ page }) => {
	const errors = collectErrors(page);
	await launchFromSetup(page);
	await prepare(page, "rotation", [6, 6], 0);
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "active");
	await expect(page.locator("[data-board] .die-cube").first()).toHaveCSS(
		"animation-duration",
		"0.65s",
	);
	await expect(page.locator("[data-dice-total]")).toHaveAttribute("data-dice-total", "—");
	await expect(page.locator(".dispatch-log")).not.toContainText("SECTOR 00 → 12");
	const originToken = page.locator('[data-board] [data-dock-player="0"] [data-player-id="0"]');
	await expect(originToken).toHaveAttribute("data-position", "0");
	await expect(originToken).toHaveAttribute("data-settled", "false");
	await expect(page.locator("[data-board]")).toHaveAttribute("data-choreography", "settled");
	await expect(page.locator("[data-dice-total]")).toHaveAttribute("data-dice-total", "12");
	await expect(page.locator(".dispatch-log")).toContainText("SECTOR 00 → 12");
	expect(errors).toEqual([]);
});

test("adaptive board keeps every tile visible and readable without document overflow", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await launchFromSetup(page);
	const metrics = await page.evaluate(() => {
		const fontSize = (selector: string): number => {
			const element = document.querySelector(selector);
			if (!element) throw new Error(`Missing ${selector}`);
			return Number.parseFloat(getComputedStyle(element).fontSize);
		};
		const tiles = [...document.querySelectorAll(".space-tile")];
		const commandMain = document.querySelector(".command-main");
		if (!commandMain) throw new Error("Command main was not mounted");
		return {
			width: window.innerWidth,
			height: window.innerHeight,
			scrollHeight: document.documentElement.scrollHeight,
			scrollWidth: document.documentElement.scrollWidth,
			tilesFit: tiles.every((tile) => {
				const rect = tile.getBoundingClientRect();
				return rect.top >= -1 && rect.bottom <= window.innerHeight + 1;
			}),
			tilesClipped: tiles.some((tile) => tile.scrollHeight > tile.clientHeight + 1),
			telemetrySeparated: tiles.every((tile) => {
				const readout = tile.querySelector(".readout");
				const rent = tile.querySelector(".rent-line");
				if (!readout || !rent) return true;
				return readout.getBoundingClientRect().bottom <= rent.getBoundingClientRect().top + 1;
			}),
			commandClipped: commandMain.scrollHeight > commandMain.clientHeight + 1,
			tileName: fontSize(".space-tile h3"),
			tileReadout: fontSize(".space-tile .readout"),
			hudEyebrow: fontSize(".command-deck .eyebrow"),
			dispatch: fontSize(".command-deck .dispatch-log p"),
			trayLabel: fontSize(".dice-tray .tray-label"),
		};
	});
	expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width + 1);
	expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.height + 1);
	expect(metrics.tilesFit).toBe(true);
	expect(metrics.tilesClipped).toBe(false);
	expect(metrics.telemetrySeparated).toBe(true);
	expect(metrics.commandClipped).toBe(false);
	expect(metrics.tileName).toBeGreaterThanOrEqual(metrics.width <= 600 ? 11 : 12);
	expect(metrics.tileReadout).toBeGreaterThanOrEqual(10);
	expect(metrics.hudEyebrow).toBeGreaterThanOrEqual(10);
	expect(metrics.dispatch).toBeGreaterThanOrEqual(10);
	expect(metrics.trayLabel).toBeGreaterThanOrEqual(10);
	expect(errors).toEqual([]);
});

test("turn rotation and reduced-motion movement are observable without sleeps", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launchFromSetup(page);
	await prepare(page, "rotation", [1, 1], 0);
	await rollAndSettle(page);
	await expectSettledPosition(page, 2);
	await page.locator('[data-action="end-turn"]').click();
	const state = await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.getState());
	expect(state?.currentPlayerIndex).toBe(1);
	await expect(page.locator(".deck-header h2")).toHaveText("CASSINI-2");
	expect(errors).toEqual([]);
});
