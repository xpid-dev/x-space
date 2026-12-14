import { expect, test } from "@playwright/test";
import {
	endTurn,
	expectGraphicsCanvas,
	expectShipAt,
	fxLoopCount,
	GRAPHICS_KEY,
	openSetup,
	placePlayer,
	roll,
	setGraphicsMode,
	snapshotSeam,
	startGameSeam,
	trackErrors,
} from "./helpers";

/**
 * Milestone 5 — Graphics Mode E2E: mid-game toggling without state loss,
 * capability-driven layer mounting, dedicated space-event effects (warp,
 * Black Hole vortex, flight trails), preference persistence, reduced-motion
 * enforcement, and clean animation teardown with zero console/page errors.
 *
 * Every sequence is deterministic through the `?xspace-test` seam.
 */

/** Wait out any in-flight ship animation, then resolve card/buy prompts. */
async function settleTurn(page: import("@playwright/test").Page): Promise<void> {
	await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	const card = page.locator('[data-dialog="card"]');
	await card.waitFor({ state: "visible", timeout: 600 }).catch(() => {});
	if (await card.isVisible()) {
		await page.locator('[data-action="resolve-card"]').click();
		await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	}
	const buy = page.locator('[data-dialog="buy"]');
	await buy.waitFor({ state: "visible", timeout: 600 }).catch(() => {});
	if (await buy.isVisible()) {
		await page.locator('[data-action="pass"]').click();
	}
}

test("toggling Graphics Mode mid-game switches layers without touching state", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 42);

	const before = await snapshotSeam(page);

	// Flip to Enhanced mid-match: the canvas backdrop + board FX layer mount.
	await setGraphicsMode(page, "enhanced");
	await expectGraphicsCanvas(page, true);
	await expect(page.locator("[data-board-fx]")).toBeVisible();

	const during = await snapshotSeam(page);
	expect(during).toEqual(before); // no state reset, no replay, nothing lost

	// Gameplay is untouched: a deterministic roll still flies and settles.
	// 1 + 2 = 3 → Andromeda Warp Gate (unowned) — the buy prompt follows.
	await roll(page, 1, 2);
	await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	await expectShipAt(page, 3, 0);
	await settleTurn(page); // pass the purchase prompt
	const rolled = await snapshotSeam(page);

	// Flip back to Classic: both canvas layers unmount, state still intact.
	await setGraphicsMode(page, "classic");
	await expectGraphicsCanvas(page, false);
	await expect(page.locator("[data-board-fx]")).toHaveCount(0);

	const after = await snapshotSeam(page);
	expect(after).toEqual(rolled);
	await expect(page.evaluate((k) => localStorage.getItem(k), GRAPHICS_KEY)).resolves.toBe(
		"classic",
	);

	expect(errors).toEqual([]);
});

test("graphics rAF loops tear down cleanly across repeated toggles", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 42);

	await setGraphicsMode(page, "enhanced");
	await expectGraphicsCanvas(page, true);
	await expect.poll(() => fxLoopCount(page)).toBeGreaterThan(0);

	// Hammer the toggle — every mount must be matched by a teardown.
	for (let i = 0; i < 3; i += 1) {
		await setGraphicsMode(page, "classic");
		await expectGraphicsCanvas(page, false);
		await setGraphicsMode(page, "enhanced");
		await expectGraphicsCanvas(page, true);
	}

	// Final teardown: zero runaway requestAnimationFrame loops.
	await setGraphicsMode(page, "classic");
	await expect.poll(() => fxLoopCount(page)).toBe(0);
	expect(errors).toEqual([]);
});

test("Enhanced flight leaves a trail effect and still lands correctly", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 42);
	await setGraphicsMode(page, "enhanced");

	await placePlayer(page, 0, 10);
	await roll(page, 1, 2); // 10 → 13, three stepped tiles

	// The FX canvas reports a live trail while the ship steps tile-by-tile.
	await expect(page.locator("[data-board-fx]")).toHaveAttribute("data-fx", /trail/, {
		timeout: 3000,
	});

	await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	await expectShipAt(page, 13, 0);
	await settleTurn(page);
	expect(errors).toEqual([]);
});

test("wormhole warp fires the hyperspace burst effect", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 42);
	await setGraphicsMode(page, "enhanced");

	await placePlayer(page, 0, 5);
	await roll(page, 1, 1); // 5 → 7 (Wormhole Alpha) → warp to 21

	// The warp burst lives ~1.1s on the FX canvas — observable via data-fx.
	await expect(page.locator("[data-board-fx]")).toHaveAttribute("data-fx", /warp/, {
		timeout: 4000,
	});

	await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	await expectShipAt(page, 21, 0);
	expect(errors).toEqual([]);
});

test("Black Hole vortex tracks a trapped ship and clears on escape", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 42);
	await setGraphicsMode(page, "enhanced");

	await placePlayer(page, 0, 12);
	await roll(page, 1, 1); // 12 → 14 (Black Hole) → captured

	// The ambient event-horizon vortex runs while the ship is trapped.
	await expect(page.locator("[data-board-fx]")).toHaveAttribute("data-fx", /vortex/, {
		timeout: 4000,
	});
	const trappedSnapshot = await snapshotSeam(page);
	const trappedPlayers = (trappedSnapshot?.players ?? []) as { inBlackHole: boolean }[];
	expect(trappedPlayers[0]?.inBlackHole).toBe(true);

	// Hand the turn over, then burn fuel to escape the event horizon.
	await endTurn(page);
	await roll(page, 1, 1); // Vega → Venus (unowned)
	await page.locator('[data-dialog="buy"] [data-action="pass"]').click();
	await endTurn(page);

	await expect(page.locator('[data-action="pay-fuel"]')).toBeVisible();
	await page.locator('[data-action="pay-fuel"]').click();

	// Freed: the vortex switches off (attribute loses the vortex kind).
	await expect(page.locator("[data-board-fx]")).not.toHaveAttribute("data-fx", /vortex/, {
		timeout: 4000,
	});
	const freedSnapshot = await snapshotSeam(page);
	const freedPlayers = (freedSnapshot?.players ?? []) as { inBlackHole: boolean }[];
	expect(freedPlayers[0]?.inBlackHole).toBe(false);
	expect(errors).toEqual([]);
});

test("graphics preference persists across reload and resume", async ({ page }) => {
	const errors = trackErrors(page);
	await openSetup(page);
	await startGameSeam(page, 2, 42);
	await setGraphicsMode(page, "enhanced");
	await expect(page.evaluate((k) => localStorage.getItem(k), GRAPHICS_KEY)).resolves.toBe(
		"enhanced",
	);

	// Reload → the saved preference boots straight into Enhanced Visuals.
	await page.reload();
	await page.locator('[data-action="resume"]').click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expectGraphicsCanvas(page, true);

	await setGraphicsMode(page, "classic");
	await expect(page.evaluate((k) => localStorage.getItem(k), GRAPHICS_KEY)).resolves.toBe(
		"classic",
	);
	await expectGraphicsCanvas(page, false);
	expect(errors).toEqual([]);
});
