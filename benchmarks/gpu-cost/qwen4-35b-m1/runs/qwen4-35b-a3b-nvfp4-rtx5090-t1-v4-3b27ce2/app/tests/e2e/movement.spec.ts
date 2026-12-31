/**
 * Milestone 1 E2E — movement mechanics against the built preview.
 *
 * Determinism contract: dice/positions are scripted through the typed
 * `window.__xspace` seam (never Math.random patching); movement tests run
 * under `prefers-reduced-motion: reduce` so choreography collapses to instant
 * settles; assertions are web-first on settled observable state (token
 * coordinates, settled-revision counter, dispatch log) — never blind sleeps.
 * The final test exercises the normal-motion choreography end to end.
 */

import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchMission(page: Page, seats = 2): Promise<string[]> {
	const errors = collectErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId(`seat-${seats}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();
	return errors;
}

async function settledRevision(page: Page): Promise<number> {
	const raw = await page.locator("[data-settled]").getAttribute("data-settled-rev");
	return Number(raw);
}

async function rollWith(
	page: Page,
	dice: readonly [number, number],
	rollTestId = "roll-dice",
): Promise<void> {
	await page.evaluate((faces) => window.__xspace?.forceDice(faces), dice);
	await page.getByTestId(rollTestId).click();
}

async function awaitSettled(page: Page, previousRevision: number): Promise<void> {
	await expect(page.locator("[data-settled]")).toHaveAttribute(
		"data-settled-rev",
		String(previousRevision + 1),
	);
	await expect(page.locator("[data-settled]")).toHaveAttribute("data-settled", "true");
}

async function expectTokenAt(page: Page, space: number, player: number): Promise<void> {
	await expect(page.locator(`[data-space="${space}"] [data-player="${player}"]`)).toBeVisible();
}

async function getSnapshot(page: Page) {
	const snapshot = await page.evaluate(() => window.__xspace?.snapshot() ?? null);
	if (!snapshot) throw new Error("__xspace.snapshot() unavailable");
	return snapshot;
}

test("opens on the Setup screen and launches into the board", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await expect(page.getByTestId("board-screen")).toHaveCount(0);
	await page.getByTestId("seat-4").click();
	await expect(page.getByTestId("seat-4")).toHaveAttribute("aria-checked", "true");
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();
	await expect(page.locator("[data-standing]")).toHaveCount(4);
	expect(errors).toEqual([]);
});

test("rolls, moves tile-by-tile, wraps around Earth, and collects the grant", async ({ page }) => {
	const errors = await launchMission(page);
	await page.evaluate(() => window.__xspace?.forcePosition(0, 26));
	const revision = await settledRevision(page);
	await rollWith(page, [2, 2]);
	await awaitSettled(page, revision);

	await expectTokenAt(page, 2, 0);
	const snapshot = await getSnapshot(page);
	expect(snapshot.players[0]?.pos).toBe(2);
	expect(snapshot.players[0]?.credits).toBe(700);
	await expect(page.getByTestId("dispatch-log")).toContainText("Earth Flyby");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha (07 → 21) warps the ship forward without a grant", async ({ page }) => {
	const errors = await launchMission(page);
	await page.evaluate(() => window.__xspace?.forcePosition(0, 5));
	const revision = await settledRevision(page);
	await rollWith(page, [1, 1]);
	await awaitSettled(page, revision);

	await expectTokenAt(page, 21, 0);
	const snapshot = await getSnapshot(page);
	expect(snapshot.players[0]?.pos).toBe(21);
	expect(snapshot.players[0]?.credits).toBe(500);
	expect(errors).toEqual([]);
});

test("Wormhole Beta (21 → 07) slingshots past Earth and pays the grant", async ({ page }) => {
	const errors = await launchMission(page);
	await page.evaluate(() => window.__xspace?.forcePosition(0, 19));
	const revision = await settledRevision(page);
	await rollWith(page, [1, 1]);
	await awaitSettled(page, revision);

	await expectTokenAt(page, 7, 0);
	const snapshot = await getSnapshot(page);
	expect(snapshot.players[0]?.pos).toBe(7);
	expect(snapshot.players[0]?.credits).toBe(700);
	await expect(page.getByTestId("dispatch-log")).toContainText("Wormhole Beta");
	expect(errors).toEqual([]);
});

test("Black Hole traps, holds, and releases on doubles", async ({ page }) => {
	const errors = await launchMission(page);
	// P0 lands on 14 and is captured.
	await page.evaluate(() => window.__xspace?.forcePosition(0, 12));
	let revision = await settledRevision(page);
	await rollWith(page, [1, 1]);
	await awaitSettled(page, revision);
	await expectTokenAt(page, 14, 0);
	await expect(page.getByTestId("trap-badge")).toBeVisible();
	let snapshot = await getSnapshot(page);
	expect(snapshot.players[0]?.inBlackHole).toBe(true);

	// P1 takes a calm turn; P0's next turn is a trapped escape roll.
	await page.getByTestId("end-turn").click();
	await rollWith(page, [1, 2]);
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("roll-for-doubles")).toBeVisible();

	// Doubles escape: freed and flown 14 + 6 = 20.
	revision = await settledRevision(page);
	await rollWith(page, [3, 3], "roll-for-doubles");
	await awaitSettled(page, revision);
	await expectTokenAt(page, 20, 0);
	snapshot = await getSnapshot(page);
	expect(snapshot.players[0]?.inBlackHole).toBe(false);
	expect(snapshot.players[0]?.pos).toBe(20);
	await expect(page.getByTestId("trap-badge")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Black Hole voluntary fuel burn escapes and allows a normal roll", async ({ page }) => {
	const errors = await launchMission(page);
	await page.evaluate(() => window.__xspace?.forcePosition(0, 12));
	let revision = await settledRevision(page);
	await rollWith(page, [1, 1]);
	await awaitSettled(page, revision);
	await expectTokenAt(page, 14, 0);

	await page.getByTestId("end-turn").click();
	await rollWith(page, [1, 2]);
	await page.getByTestId("end-turn").click();

	await page.getByTestId("burn-fuel").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
	const snapshot = await getSnapshot(page);
	expect(snapshot.players[0]?.inBlackHole).toBe(false);
	expect(snapshot.players[0]?.credits).toBe(450);

	revision = await settledRevision(page);
	await rollWith(page, [2, 3]);
	await awaitSettled(page, revision);
	await expectTokenAt(page, 19, 0);
	expect(errors).toEqual([]);
});

test("normal-motion choreography completes inside the assertion budget", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");
	await page.getByTestId("seat-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();

	const revision = await settledRevision(page);
	await page.evaluate(() => window.__xspace?.forceDice([1, 2]));
	await page.getByTestId("roll-dice").click();
	// The revision only flips after the full tumble + flight + arrival sequence.
	await expect(page.locator("[data-settled]")).toHaveAttribute(
		"data-settled-rev",
		String(revision + 1),
	);
	await expect(page.locator("[data-settled]")).toHaveAttribute("data-settled", "true");
	await expectTokenAt(page, 3, 0);
	expect(errors).toEqual([]);
});
