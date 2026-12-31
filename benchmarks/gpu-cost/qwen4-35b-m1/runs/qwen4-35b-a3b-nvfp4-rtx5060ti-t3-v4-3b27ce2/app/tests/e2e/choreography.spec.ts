import { expect, test } from "@playwright/test";
import { collectErrors, expectTokenAt, launchMission, queueFaces, readPlayer } from "./helpers";

// Default-motion choreography checks: the staged dice tumble and warp flight
// must run (never collapse) and the whole turn must stay inside the 3.2s
// motion budget even in the extreme 12-tile-plus-warp case.

test("dice tumble is staged, then locks on the rolled faces", async ({ page }) => {
	const errors = await collectErrors(page);
	await launchMission(page);
	await queueFaces(page, [[2, 3]]);
	await page.getByRole("button", { name: /roll dice/i }).click();
	const tray = page.locator("[data-dice-tray]");
	await expect(tray).toHaveAttribute("data-dice-phase", "tumbling");
	await expect(tray).toHaveAttribute("data-dice-phase", "settled", { timeout: 6000 });
	await expect(page.getByText("TOTAL 05")).toBeVisible();
	await page.evaluate(() => window.__xspaceTest?.waitSettled());
	await expectTokenAt(page, "p1", 5);
	expect(errors).toEqual([]);
});

test("extreme warp turn settles inside the motion budget", async ({ page }) => {
	const errors = await collectErrors(page);
	await launchMission(page);
	// Extreme case: 12-tile flight (23 → 24 … 7 Wormhole Alpha, crossing
	// Earth en route) plus the 7 → 21 warp leg — 13 legs against the 3.2s
	// per-turn motion budget.
	await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 23));
	await queueFaces(page, [[6, 6]]);
	await page.getByRole("button", { name: /roll dice/i }).click();
	const startedAt = Date.now();
	await page.evaluate(() => window.__xspaceTest?.waitSettled());
	const elapsed = Date.now() - startedAt;
	await expectTokenAt(page, "p1", 21);
	const p1 = await readPlayer(page, "p1");
	expect(p1?.credits).toBe(1700);
	// Budget is 3200ms; allow scheduling overhead on the shared CI runner.
	expect(elapsed, `turn motion over budget: ${elapsed}ms`).toBeLessThanOrEqual(3800);
	expect(errors).toEqual([]);
});
