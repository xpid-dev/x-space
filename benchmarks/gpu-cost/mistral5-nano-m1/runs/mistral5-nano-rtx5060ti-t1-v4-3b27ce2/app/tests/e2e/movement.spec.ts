import { expect, type Page, test } from "@playwright/test";
import { BLACK_HOLE_ESCAPE_COST } from "../../src/lib/engine/board";
import type { E2EScenario } from "../../src/lib/stores/game.svelte";

type Dice = readonly [number, number];
type FlightSample = { warp: boolean; ship: boolean; destination: boolean; action: boolean };

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function openMission(page: Page, scenario?: E2EScenario): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.getByRole("button", { name: /Launch Mission/ }).click();
	await expect(page.locator('[data-screen="board"]')).toBeVisible();
	await expect(page.locator("[data-space-index]")).toHaveCount(28);
	if (scenario) {
		await page.evaluate((name) => {
			const hook = window.__SPACE_MONOPOLY_E2E__;
			if (!hook) throw new Error("E2E hook missing after Setup.");
			hook.loadScenario(name);
		}, scenario);
	}
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "true");
}

async function queueDice(page: Page, ...rolls: Dice[]): Promise<void> {
	await page.evaluate((values) => {
		const hook = window.__SPACE_MONOPOLY_E2E__;
		if (!hook) throw new Error("E2E hook missing.");
		hook.queueDice(values);
	}, rolls);
}

async function roll(page: Page, first: number, second: number): Promise<void> {
	await queueDice(page, [first, second] as const);
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "true");
}

async function expectShip(page: Page, playerId: number, position: number): Promise<void> {
	await expect(
		page.locator(`[data-player-id="${playerId}"][data-position="${position}"]`),
	).toHaveCount(1);
}

test("Setup is mandatory and a normal roll settles after readable movement", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await openMission(page);
	await queueDice(page, [6, 6]);
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "false");
	await expect(page.locator(".dice-tray")).toHaveAttribute("data-dice-total", "—");
	await expect(page.locator('[data-action="roll"]')).toBeDisabled();
	await expect(page.locator(".dispatch-log")).not.toContainText("rolled 12");
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "true");
	await expect(page.locator(".dice-tray")).toHaveAttribute("data-dice-total", "12");
	await expect(page.locator('[data-action="end-turn"]')).toBeEnabled();
	await expect(page.locator(".dispatch-log")).toContainText("rolled 12");
	await expect(page.locator(".flight-fx")).toHaveCount(0);
	await expectShip(page, 0, 12);
	expect(errors).toEqual([]);
});

test("live reduced-motion changes settle an active roll immediately", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await openMission(page);
	await queueDice(page, [6, 6]);
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "false");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-dice-locked", "true");
	await expect(page.locator(".flight-fx")).toHaveCount(0);
	await expectShip(page, 0, 12);
	expect(errors).toEqual([]);
});

test("normal-speed wormhole flight keeps its destination and action visible", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await openMission(page, "beta");
	await queueDice(page, [1, 1]);
	await page.evaluate(() => {
		const samples: FlightSample[] = [];
		const visible = (element: Element | null, aboveDeck = true): boolean => {
			if (!element) return false;
			const rect = element.getBoundingClientRect();
			const deck = document.querySelector("[data-action-deck]")?.getBoundingClientRect();
			const bottom =
				aboveDeck && window.innerWidth <= 600
					? (deck?.top ?? window.innerHeight)
					: window.innerHeight;
			return (
				rect.top >= 0 && rect.bottom <= bottom && Number(getComputedStyle(element).opacity) > 0
			);
		};
		const sample = (): void => {
			samples.push({
				warp: Boolean(document.querySelector(".exit-ring")),
				ship: visible(document.querySelector(".flight-ship")),
				destination: visible(document.querySelector('[data-space-index="7"]')),
				action: visible(
					document.querySelector('[data-action="end-turn"], [data-action="roll"]'),
					false,
				),
			});
		};
		sample();
		const timer = window.setInterval(sample, 25);
		window.setTimeout(() => window.clearInterval(timer), 3500);
		(window as Window & { __flightSamples?: FlightSample[] }).__flightSamples = samples;
	});
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "false");
	await expect(page.locator(".flight-fx")).toBeVisible();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "true");
	await expect(page.locator(".flight-fx")).toHaveCount(0);
	await expectShip(page, 0, 7);
	const samples = await page.evaluate(
		() => (window as Window & { __flightSamples?: FlightSample[] }).__flightSamples ?? [],
	);
	const warpSamples = samples.filter((sample) => sample.warp && sample.ship);
	expect(warpSamples.length).toBeGreaterThan(0);
	if (page.viewportSize()?.width === 390) {
		expect(warpSamples.filter((sample) => !sample.destination || !sample.action)).toEqual([]);
	}
	expect(errors).toEqual([]);
});

test("normal-speed Black Hole capture settles with the ship trapped", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await openMission(page, "black-hole");
	await queueDice(page, [1, 1]);
	await page.locator('[data-action="roll"]').click();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "false");
	await expect(page.locator(".flight-fx")).toBeVisible();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "true");
	await expect(page.locator(".flight-fx")).toHaveCount(0);
	await expectShip(page, 0, 14);
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-trapped", "true");
	expect(errors).toEqual([]);
});

test("wrap-around awards Earth and reduced motion settles instantly", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openMission(page, "wrap");
	await roll(page, 2, 2);
	await expectShip(page, 0, 2);
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-credits", "1700");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps once to Beta", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openMission(page, "alpha");
	await roll(page, 1, 1);
	await expectShip(page, 0, 21);
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-credits", "1500");
	expect(errors).toEqual([]);
});

test("Wormhole Beta crosses Earth and warps to Alpha", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openMission(page, "beta");
	await roll(page, 1, 1);
	await expectShip(page, 0, 7);
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-credits", "1700");
	expect(errors).toEqual([]);
});

test("Black Hole capture is observable and paid escape reuses the failed roll", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openMission(page, "black-hole");
	await roll(page, 1, 1);
	await expectShip(page, 0, 14);
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-trapped", "true");

	await page.locator('[data-action="new-game"]').click();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.getByRole("button", { name: /Launch Mission/ }).click();
	await page.evaluate(() => window.__SPACE_MONOPOLY_E2E__?.loadScenario("black-hole-release"));
	await roll(page, 1, 2);
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-phase", "escape-choice");
	await expectShip(page, 0, 14);
	await expect(page.locator('[data-action="pay-escape"]')).toHaveText(
		`Pay ${BLACK_HOLE_ESCAPE_COST} CR`,
	);
	await page.locator('[data-action="pay-escape"]').click();
	await expect(page.locator('[data-screen="board"]')).toHaveAttribute("data-settled", "true");
	await expectShip(page, 0, 17);
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-credits", "1450");
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-trapped", "false");
	await expect(page.locator(".dispatch-log")).toContainText(
		`${BLACK_HOLE_ESCAPE_COST} CR thruster burn`,
	);
	expect(errors).toEqual([]);
});

test("turn rotation and board geometry remain usable without horizontal overflow", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await openMission(page);
	await roll(page, 1, 1);
	await expectShip(page, 0, 2);
	if (page.viewportSize()?.width === 390) {
		await expect
			.poll(() =>
				page.evaluate(() => {
					const tile = document.querySelector('[data-space-index="2"]');
					const action = document.querySelector('[data-action="end-turn"]');
					if (!tile || !action) return false;
					const tileRect = tile.getBoundingClientRect();
					const actionRect = action.getBoundingClientRect();
					return (
						tileRect.top >= 0 &&
						tileRect.bottom <= actionRect.top &&
						actionRect.bottom <= window.innerHeight
					);
				}),
			)
			.toBe(true);
	}
	await page.locator('[data-action="end-turn"]').click();
	await expect(page.locator("[data-action-deck]")).toHaveAttribute("data-current-player", "1");
	await roll(page, 1, 2);
	await expectShip(page, 1, 3);
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
		.toBe(true);
	expect(errors).toEqual([]);
});
