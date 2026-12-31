/**
 * Milestone 1 E2E: movement, wrap-around, wormholes, Black Hole — asserted
 * against the built preview at desktop AND mobile viewports (both Playwright
 * projects run this spec). Zero console/page errors are collected for every
 * test (folded in from the old smoke spec).
 *
 * Determinism comes from the narrow typed `window.__xspace` seam (forced dice
 * + match setup) — never from Math.random patching or blind sleeps. Settled
 * state is asserted through web-first attributes: `[data-board]`
 * `data-settled` gates, `[data-player]` `data-pos` / `data-credits` /
 * `data-trapped` carry the truth.
 */
import { expect, type Page, test } from "@playwright/test";
import type { XSpaceSeam } from "../../src/lib/stores/test-seam";

type SeamWindow = Window & { __xspace?: XSpaceSeam };

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function boot(page: Page): Promise<string[]> {
	const errors = collectErrors(page);
	await page.goto("/");
	await expect(page.locator("[data-setup-screen]")).toBeVisible();
	return errors;
}

async function launch(page: Page): Promise<string[]> {
	const errors = await boot(page);
	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "true");
	return errors;
}

async function settle(page: Page): Promise<void> {
	await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "true", {
		timeout: 8000,
	});
}

async function place(page: Page, playerId: number, pos: number): Promise<void> {
	await page.evaluate(
		({ id, target }) => {
			const seam = (window as SeamWindow).__xspace;
			seam?.place(id, target);
		},
		{ id: playerId, target: pos },
	);
}

async function rollSeam(page: Page, dice: [number, number]): Promise<void> {
	await page.evaluate((faces) => {
		const seam = (window as SeamWindow).__xspace;
		seam?.forceDice(faces);
		seam?.roll();
	}, dice);
	await settle(page);
}

async function endTurns(page: Page, count: number): Promise<void> {
	await page.evaluate((times) => {
		const seam = (window as SeamWindow).__xspace;
		for (let i = 0; i < times; i += 1) seam?.endTurn();
	}, count);
}

const token = (page: Page, id: number) => page.locator(`[data-board] [data-player="${id}"]`);
const stripRow = (page: Page, id: number) =>
	page.locator(`[data-player-strip] [data-player="${id}"]`);

test("setup is the entry screen and launching reaches a settled board", async ({ page }) => {
	const errors = await boot(page);
	// Zero horizontal overflow even before launch.
	await expect
		.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2))
		.toBe(true);
	const finalErrors = await launch(page);
	expect(finalErrors).toEqual(errors);
	expect(errors).toEqual([]);
});

test("fleet size selector configures the roster", async ({ page }) => {
	await boot(page);
	await page.getByRole("button", { name: /3 seats/i }).click();
	await page.getByRole("button", { name: /launch mission/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expect(page.locator("[data-player-strip] > li")).toHaveCount(3);
});

test("forced dice move the token to the settled sector via the ROLL DICE CTA", async ({ page }) => {
	const errors = await launch(page);
	await place(page, 0, 3);
	await page.evaluate(() => {
		const seam = (window as SeamWindow).__xspace;
		seam?.forceDice([2, 3]);
	});
	await page.locator('[data-cta="roll"]').click();
	await settle(page);
	await expect(token(page, 0)).toHaveAttribute("data-pos", "8");
	await expect(stripRow(page, 0)).toHaveAttribute("data-credits", "1500");
	expect(errors).toEqual([]);
});

test("wrap-around 26 → 2 pays the Earth grant exactly once", async ({ page }) => {
	const errors = await launch(page);
	await place(page, 0, 26);
	await rollSeam(page, [1, 3]);
	await expect(token(page, 0)).toHaveAttribute("data-pos", "2");
	await expect(stripRow(page, 0)).toHaveAttribute("data-credits", "1700");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 → 21 without a grant", async ({ page }) => {
	const errors = await launch(page);
	await place(page, 0, 5);
	await rollSeam(page, [1, 1]);
	await expect(token(page, 0)).toHaveAttribute("data-pos", "21");
	await expect(stripRow(page, 0)).toHaveAttribute("data-credits", "1500");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 → 7 and pays the Earth grant", async ({ page }) => {
	const errors = await launch(page);
	await place(page, 0, 19);
	await rollSeam(page, [1, 1]);
	await expect(token(page, 0)).toHaveAttribute("data-pos", "7");
	await expect(stripRow(page, 0)).toHaveAttribute("data-credits", "1700");
	expect(errors).toEqual([]);
});

test("Black Hole traps on landing; doubles escape frees and moves", async ({ page }) => {
	const errors = await launch(page);
	await place(page, 0, 12);
	await rollSeam(page, [1, 1]);
	await expect(token(page, 0)).toHaveAttribute("data-pos", "14");
	await expect(stripRow(page, 0)).toHaveAttribute("data-trapped", "true");
	// Rotate back to player 0 and roll doubles out of the Event Horizon.
	await endTurns(page, 2);
	await rollSeam(page, [3, 3]);
	await expect(token(page, 0)).toHaveAttribute("data-pos", "20");
	await expect(stripRow(page, 0)).toHaveAttribute("data-trapped", "false");
	expect(errors).toEqual([]);
});

test("burning fuel frees the trapped commander before rolling", async ({ page }) => {
	const errors = await launch(page);
	await place(page, 0, 12);
	await rollSeam(page, [1, 1]);
	await expect(stripRow(page, 0)).toHaveAttribute("data-trapped", "true");
	// Rotate back to the trapped commander (fuel can only be burned on a
	// fresh await-roll turn).
	await endTurns(page, 2);
	await page.evaluate(() => {
		const seam = (window as SeamWindow).__xspace;
		seam?.payFuel();
	});
	await settle(page);
	await expect(stripRow(page, 0)).toHaveAttribute("data-credits", "1450");
	await expect(stripRow(page, 0)).toHaveAttribute("data-trapped", "false");
	await rollSeam(page, [1, 2]);
	await expect(token(page, 0)).toHaveAttribute("data-pos", "17");
	expect(errors).toEqual([]);
});

test("turn-3 auto-pay frees a trapped commander", async ({ page }) => {
	const errors = await launch(page);
	await place(page, 0, 12);
	await rollSeam(page, [1, 1]);
	await expect(stripRow(page, 0)).toHaveAttribute("data-trapped", "true");
	await endTurns(page, 2);
	for (let turn = 0; turn < 3; turn += 1) {
		await rollSeam(page, [1, 2]);
		await endTurns(page, 2);
	}
	await expect(stripRow(page, 0)).toHaveAttribute("data-credits", "1450");
	await expect(stripRow(page, 0)).toHaveAttribute("data-trapped", "false");
	await expect(token(page, 0)).toHaveAttribute("data-pos", "14");
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("rolls settle instantly with correct positions", async ({ page }) => {
		const errors = await launch(page);
		await place(page, 0, 4);
		await rollSeam(page, [3, 4]);
		await expect(token(page, 0)).toHaveAttribute("data-pos", "11");
		await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "true");
		expect(errors).toEqual([]);
	});
});
