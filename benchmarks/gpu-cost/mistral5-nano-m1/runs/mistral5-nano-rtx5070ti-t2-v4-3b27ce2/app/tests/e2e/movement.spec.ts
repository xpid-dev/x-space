import { expect, type Page, test } from "@playwright/test";
import type { E2EPrepare } from "../../src/lib/stores/game.svelte";

const collectors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
	const errors: string[] = [];
	collectors.set(page, errors);
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
});

test.afterEach(async ({ page }) => {
	expect(collectors.get(page) ?? []).toEqual([]);
});

async function launch(page: Page, reduced = false): Promise<void> {
	if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	await expect(page.locator(".game-screen")).toHaveCount(0);
	await expect(page.evaluate(() => Boolean(window.__XSPACE_E2E__))).resolves.toBe(false);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
	await expect(page.locator(".game-screen")).toBeVisible();
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "settled");
	await expect(page.locator(".space-tile")).toHaveCount(28);
}

async function prepare(page: Page, scenario: E2EPrepare): Promise<void> {
	await page.evaluate((value) => {
		if (!window.__XSPACE_E2E__) throw new Error("E2E seam is not installed");
		window.__XSPACE_E2E__.prepare(value);
	}, scenario);
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "settled");
}

async function expectShip(page: Page, player: number, space: number): Promise<void> {
	await expect(page.locator(`[data-player="${player}"][data-space]`)).toHaveAttribute(
		"data-space",
		String(space),
	);
}

async function returnToFirstPlayer(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
	await prepare(page, { dice: [1, 1] });
	await roll(page);
	await page.getByRole("button", { name: "END TURN" }).click();
	await expect(page.locator('[data-active-player="0"]')).toBeVisible();
}

test("Setup launches a four-ship mission and normal dice choreography settles on the rolled tile", async ({
	page,
}) => {
	await page.goto("/?e2e=1");
	await page.getByRole("button", { name: "4 PILOTS" }).click();
	await expect(page.locator(".fleet-seat-card:not(.standby)")).toHaveCount(4);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator(".space-tile")).toHaveCount(28);
	await expect(page.locator("[data-player][data-space]")).toHaveCount(4);
	await prepare(page, { position: 0, dice: [1, 2] });
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "tumble");
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "settled");
	await expectShip(page, 0, 3);
});

test("wrap-around and Earth grant settle at Space 02 with 1,700 CR", async ({ page }) => {
	await launch(page, true);
	await prepare(page, { position: 26, dice: [2, 2] });
	await roll(page);
	await expectShip(page, 0, 2);
	await expect(page.locator('[data-credits="0"]')).toHaveText("1,700 CR");
});

test("Wormhole Alpha warps once to Beta", async ({ page }) => {
	await launch(page, true);
	await prepare(page, { position: 5, dice: [1, 1] });
	await roll(page);
	await expectShip(page, 0, 21);
	await expect(page.locator(".dispatch-log")).toContainText("Wormhole Alpha");
});

test("Wormhole Beta crosses Earth and settles at Alpha with the grant", async ({ page }) => {
	await launch(page, true);
	await prepare(page, { position: 19, dice: [1, 1] });
	await roll(page);
	await expectShip(page, 0, 7);
	await expect(page.locator('[data-credits="0"]')).toHaveText("1,700 CR");
});

test("Black Hole capture and doubles release are observable in the browser", async ({ page }) => {
	await launch(page, true);
	await prepare(page, { position: 12, dice: [1, 1] });
	await roll(page);
	await expectShip(page, 0, 14);
	await expect(page.locator('[data-standing-player="0"]')).toContainText("TRAPPED");
	await returnToFirstPlayer(page);
	await prepare(page, { position: 14, inBlackHole: true, blackHoleTurns: 0, dice: [2, 2] });
	await roll(page);
	await expectShip(page, 0, 18);
	await expect(page.locator('[data-standing-player="0"]')).not.toContainText("TRAPPED");
});

test("manual fuel spends 50 CR and the next turn can move", async ({ page }) => {
	await launch(page, true);
	await prepare(page, { position: 14, inBlackHole: true, credits: 1500 });
	await page.getByRole("button", { name: "PAY 50 CR FUEL" }).click();
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "settled");
	await expect(page.locator('[data-credits="0"]')).toHaveText("1,450 CR");
	await expectShip(page, 0, 14);
	await returnToFirstPlayer(page);
	await prepare(page, { position: 14, dice: [1, 1] });
	await roll(page);
	await expectShip(page, 0, 16);
});

test("a twelve-hop wormhole resolves through its staged arrival within the browser assertion budget", async ({
	page,
}) => {
	await launch(page);
	await prepare(page, { position: 9, dice: [6, 6] });
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "arrival");
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "settled");
	await expectShip(page, 0, 7);
	await expect(page.locator('[data-credits="0"]')).toHaveText("1,700 CR");
});

test("mid-flight reduced-motion change fast-forwards and rapid reset cancels cleanly", async ({
	page,
}) => {
	await launch(page);
	await prepare(page, { position: 0, dice: [6, 6] });
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "tumble");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "settled");
	await expectShip(page, 0, 12);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await returnToFirstPlayer(page);
	await prepare(page, { position: 0, dice: [6, 6] });
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".game-screen")).toHaveAttribute("data-phase", "tumble");
	await page.getByRole("button", { name: "NEW GAME" }).click();
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	await expect(page.locator(".game-screen")).toHaveCount(0);
});
