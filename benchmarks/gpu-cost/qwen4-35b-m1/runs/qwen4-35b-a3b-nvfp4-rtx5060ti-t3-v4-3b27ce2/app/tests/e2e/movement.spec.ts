import { expect, test } from "@playwright/test";
import {
	collectErrors,
	endTurn,
	expectTokenAt,
	launchMission,
	queueFaces,
	readPlayer,
	rollAndSettle,
} from "./helpers";

// Deterministic movement & choreography coverage. The `?xspace-test=1` seam
// injects dice faces and teleport positions without patching Math.random;
// reduced-motion keeps every beat synchronous so assertions are race-free.
//
// Board landmarks: Earth 0 · anomaly 4/10/22/26 · wormhole 7 · subspace 11/25
// black hole 14 · wormhole 21.

test.describe("deterministic movement", () => {
	test("basic move, ring wrap, and Earth flyby grant", async ({ page }) => {
		const errors = await collectErrors(page);
		await launchMission(page);
		await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 26));
		await queueFaces(page, [[1, 3]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 2);
		const p1 = await readPlayer(page, "p1");
		expect(p1?.credits).toBe(1500 + 200);
		const p2 = await readPlayer(page, "p2");
		expect(p2?.position).toBe(0);
		expect(p2?.credits).toBe(1500);
		expect(errors).toEqual([]);
	});

	test("Wormhole Alpha (7→21) warps without Earth grant", async ({ page }) => {
		const errors = await collectErrors(page);
		await launchMission(page);
		await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 5));
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 21);
		const p1 = await readPlayer(page, "p1");
		expect(p1?.credits).toBe(1500);
		expect(errors).toEqual([]);
	});

	test("Wormhole Beta (21→7) crosses Earth and grants once", async ({ page }) => {
		const errors = await collectErrors(page);
		await launchMission(page);
		await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 19));
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 7);
		const p1 = await readPlayer(page, "p1");
		expect(p1?.credits).toBe(1500 + 200);
		expect(errors).toEqual([]);
	});

	test("warp leg that crosses Earth grants exactly once", async ({ page }) => {
		const errors = await collectErrors(page);
		await launchMission(page);
		await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 25));
		await queueFaces(page, [[4, 6]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 21);
		const p1 = await readPlayer(page, "p1");
		expect(p1?.credits).toBe(1500 + 200);
		expect(errors).toEqual([]);
	});

	test("Black Hole: capture, trapped rolls, doubles escape", async ({ page }) => {
		const errors = await collectErrors(page);
		await launchMission(page);
		await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 12));
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 14);
		await expect(page.locator('[data-player="p1"] [data-role="trapped-badge"]')).toBeVisible();
		expect((await readPlayer(page, "p1"))?.inBlackHole).toBe(true);

		// p2 passes; p1 stays trapped on a non-doubles roll.
		await endTurn(page);
		await queueFaces(page, [[2, 2]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p2", 4);
		await endTurn(page);
		await queueFaces(page, [[1, 2]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 14);
		expect((await readPlayer(page, "p1"))?.inBlackHole).toBe(true);
		expect((await readPlayer(page, "p1"))?.blackHoleTurns).toBe(1);
		await endTurn(page);
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p2", 6);
		await endTurn(page);

		// Doubles breaks the Event Horizon and the ship flies the rolled sum.
		await queueFaces(page, [[3, 3]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 20);
		const p1 = await readPlayer(page, "p1");
		expect(p1?.inBlackHole).toBe(false);
		expect(p1?.credits).toBe(1500);
		expect(errors).toEqual([]);
	});

	test("Black Hole: thruster fuel burn releases the ship before rolling", async ({ page }) => {
		const errors = await collectErrors(page);
		await launchMission(page);
		await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 12));
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 14);
		await endTurn(page);
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p2", 2);

		await endTurn(page);
		await page.getByRole("button", { name: /burn/i }).click();
		const freed = await readPlayer(page, "p1");
		expect(freed?.credits).toBe(1450);
		expect(freed?.inBlackHole).toBe(false);
		await expect(page.getByRole("button", { name: /burn/i })).toHaveCount(0);

		await queueFaces(page, [[2, 2]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 18);
		expect(errors).toEqual([]);
	});

	test("Black Hole: auto fuel burn after three trapped turns", async ({ page }) => {
		const errors = await collectErrors(page);
		await launchMission(page);
		await page.evaluate(() => window.__xspaceTest?.setPlayerPosition("p1", 12));
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p1", 14);
		await endTurn(page);

		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p2", 2);
		await endTurn(page);

		await queueFaces(page, [[1, 2]]);
		await rollAndSettle(page);
		expect((await readPlayer(page, "p1"))?.blackHoleTurns).toBe(1);
		await endTurn(page);
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p2", 4);
		await endTurn(page);

		await queueFaces(page, [[2, 3]]);
		await rollAndSettle(page);
		expect((await readPlayer(page, "p1"))?.blackHoleTurns).toBe(2);
		await endTurn(page);
		await queueFaces(page, [[1, 1]]);
		await rollAndSettle(page);
		await expectTokenAt(page, "p2", 6);
		await endTurn(page);

		// Third trapped roll: engine auto-burns 50 CR and releases in place.
		await queueFaces(page, [[4, 5]]);
		await rollAndSettle(page);
		const p1 = await readPlayer(page, "p1");
		expect(p1?.inBlackHole).toBe(false);
		expect(p1?.credits).toBe(1450);
		await expectTokenAt(page, "p1", 14);
		expect(errors).toEqual([]);
	});
});
