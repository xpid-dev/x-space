import { expect, type Page, test } from "@playwright/test";

/**
 * Movement & special-space coverage against the built static preview.
 *
 * Deterministic dice seam: `?dice=a-b,c-d,…` queues fixed 2d6 pairs consumed
 * one per roll (see src/lib/stores/game.svelte.ts). Assertions are web-first
 * on settled state (`data-settled` + token `data-pos`) — never blind sleeps.
 */

const errors: string[] = [];

function trackErrors(page: Page): void {
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
}

async function launch(page: Page, seed?: string): Promise<void> {
	await page.goto(seed ? `/?dice=${seed}` : "/");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId("launch-mission").click();
	await expect(page.locator("[data-board]")).toBeVisible();
}

async function rollAndWait(page: Page): Promise<void> {
	await page.getByTestId("roll-dice").click();
	await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "true");
}

async function endTurn(page: Page): Promise<void> {
	await page.getByTestId("end-turn").click();
}

async function expectSettled(page: Page, playerId: number, pos: number): Promise<void> {
	await expect(page.locator(`[data-player="${playerId}"]`)).toHaveAttribute(
		"data-pos",
		String(pos),
	);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-settled", "true");
}

function creditsOf(page: Page, playerId: number) {
	return page.locator(`[data-player-stand="${playerId}"]`);
}

test.beforeEach(({ page }) => {
	errors.length = 0;
	trackErrors(page);
});

test("setup is the entry screen and launching reaches the board", async ({ page }) => {
	await launch(page);
	await expect(page.locator("[data-screen='board']")).toBeVisible();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
});

test("movement wraps around Earth and pays the Mission Grant once", async ({ page }) => {
	// p0: 9 → (p1: 2) → 19 → (p1: 5) → 26 → (p1: 2→warp→21) → 26+5 = 31 % 28 = 3
	await launch(page, "6-3,1-1,5-5,1-2,4-3,1-1,3-2");
	await rollAndWait(page);
	await expectSettled(page, 0, 9);
	await endTurn(page);

	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 2);
	await endTurn(page);

	await rollAndWait(page);
	await expectSettled(page, 0, 19);
	await endTurn(page);

	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 5);
	await endTurn(page);

	await rollAndWait(page);
	await expectSettled(page, 0, 26);
	await endTurn(page);

	// Wormhole Alpha: 2 + 5 = 7 → warps to 21 without an Earth payout.
	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 21);
	await endTurn(page);

	// 26 + 5 = 31 → wraps past Earth to 3, +200 CR exactly once.
	await rollAndWait(page);
	await expectSettled(page, 0, 3);
	await expect(creditsOf(page, 0)).toContainText("1,700 CR");
	await expect(creditsOf(page, 1)).toContainText("1,500 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps to Alpha, passing Earth for +200 CR", async ({ page }) => {
	// p0: 9 → (p1: 12) → 9+12 = 21 → warp to 7 (+200 Earth flyby)
	await launch(page, "6-3,6-6,6-6");
	await rollAndWait(page);
	await expectSettled(page, 0, 9);
	await endTurn(page);

	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 12);
	await endTurn(page);

	await rollAndWait(page);
	await expectSettled(page, 0, 7);
	await expect(creditsOf(page, 0)).toContainText("1,700 CR");
	await expect(page.locator(".log")).toContainText("warped");
	expect(errors).toEqual([]);
});

test("Black Hole traps, then doubles free the ship", async ({ page }) => {
	// p0: 12 → (p1: 2) → 14 trapped. p1: 2+6 = 8. p0 doubles 3+3 → freed, 14+6 = 20.
	await launch(page, "6-6,1-1,1-1,3-3,3-3");
	await rollAndWait(page);
	await expectSettled(page, 0, 12);
	await endTurn(page);

	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 2);
	await endTurn(page);

	await rollAndWait(page);
	await expectSettled(page, 0, 14);
	await expect(page.locator(".badge.trap")).toBeVisible();
	await endTurn(page);

	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 8);
	await endTurn(page);

	await rollAndWait(page);
	await expectSettled(page, 0, 20);
	await expect(page.locator(".badge.trap")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("trapped ship can burn fuel for a voluntary escape", async ({ page }) => {
	// p0: 12 → (p1: 2) → 14 trapped. On p0's next turn: voluntary fuel burn.
	await launch(page, "6-6,1-1,1-1,2-2");
	await rollAndWait(page);
	await expectSettled(page, 0, 12);
	await endTurn(page);

	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 2);
	await endTurn(page);

	await rollAndWait(page);
	await expectSettled(page, 0, 14);
	await endTurn(page);

	await page.getByTestId("roll-dice").click();
	await expectSettled(page, 1, 6);
	await endTurn(page);

	await page.getByTestId("burn-fuel").click();
	await expect(page.getByTestId("end-turn")).toBeVisible();
	await expect(creditsOf(page, 0)).toContainText("1,450 CR");
	await expect(page.locator(".badge.trap")).toHaveCount(0);
	await expectSettled(page, 0, 14);
	expect(errors).toEqual([]);
});

test("trapped ship auto-pays and is released on the third trapped turn", async ({ page }) => {
	// p0: 12 → (p1: 2) → 14 trapped; p0 burns fuel turns 1–2, forced release on turn 3.
	// p1 track: 2 → 6 → 12 → 20 (never hits a special space).
	await launch(page, "6-6,1-1,1-1,2-2,2-3,3-3,5-1,6-2,3-2");
	await rollAndWait(page);
	await expectSettled(page, 0, 12);
	await endTurn(page);

	await page.getByTestId("roll-dice").click(); // p1 → 2
	await expectSettled(page, 1, 2);
	await endTurn(page);

	await rollAndWait(page); // p0 → 14 trapped
	await expectSettled(page, 0, 14);
	await endTurn(page);

	await page.getByTestId("roll-dice").click(); // p1 → 6
	await expectSettled(page, 1, 6);
	await endTurn(page);

	await rollAndWait(page); // p0 trapped turn 1
	await expect(creditsOf(page, 0)).toContainText("1,450 CR");
	await endTurn(page);

	await page.getByTestId("roll-dice").click(); // p1 → 12
	await expectSettled(page, 1, 12);
	await endTurn(page);

	await rollAndWait(page); // p0 trapped turn 2
	await expect(creditsOf(page, 0)).toContainText("1,400 CR");
	await endTurn(page);

	await page.getByTestId("roll-dice").click(); // p1 → 20
	await expectSettled(page, 1, 20);
	await endTurn(page);

	await rollAndWait(page); // p0 trapped turn 3 → forced release
	await expect(creditsOf(page, 0)).toContainText("1,350 CR");
	await expect(page.locator(".badge.trap")).toHaveCount(0);
	await expect(page.locator(".log")).toContainText("auto-released");
	expect(errors).toEqual([]);
});

test("prefers-reduced-motion collapses choreography to instant settles", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await launch(page, "4-3");
	await page.getByTestId("roll-dice").click();
	// 0 + 7 = 7 → warp → 21, with no tumble/flight beats in between.
	await expectSettled(page, 0, 21);
	expect(errors).toEqual([]);
});
