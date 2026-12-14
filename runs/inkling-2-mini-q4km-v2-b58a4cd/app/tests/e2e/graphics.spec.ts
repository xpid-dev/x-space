/**
 * Milestone 5 E2E — Enhanced Graphics mode.
 *
 * Coverage: capability-driven default, the persisted toggle, mid-game toggling
 * without state loss, prefers-reduced-motion behavior, enhanced effects
 * (wormhole streak, Black Hole vortex, Earth grant badge), canvas teardown on
 * mode toggle, and zero console/page errors throughout.
 */
import { expect, type Page, test } from "@playwright/test";
import {
	endTurnAndSettle,
	launchNewMatch,
	pass,
	rollAndSettle,
	seamState,
	setDice,
	setPosition,
	waitForSeam,
} from "./seam-helper";

function watchErrors(page: Page) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function canvasCount(page: Page): Promise<number> {
	return page.locator('[data-testid="graphics-backdrop"]').count();
}

async function toggleToEnhanced(page: Page) {
	const label = ((await page.getByTestId("graphics-toggle").textContent()) ?? "")
		.trim()
		.toLowerCase();
	if (label !== "enhanced") await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("graphics-toggle")).toContainText("Enhanced");
}

test.describe("graphics mode", () => {
	test("defaults to Enhanced on a capable device and toggles to Classic", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		const toggle = page.getByTestId("graphics-toggle");
		await expect(toggle).toBeVisible();
		// Headless CI hardware (5 cores, 2D canvas available) → Enhanced is the default.
		await expect(toggle).toContainText("Enhanced");
		await expect(toggle).toHaveAttribute("aria-pressed", "true");
		expect(await canvasCount(page)).toBe(1);

		await toggle.click();
		await expect(page.getByTestId("graphics-toggle")).toContainText("Classic");
		expect(await canvasCount(page)).toBe(0);

		expect(errors).toEqual([]);
	});

	test("persists the graphics choice across reload", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);

		await page.getByTestId("graphics-toggle").click();
		await expect(page.getByTestId("graphics-toggle")).toContainText("Classic");
		const stored = await page.evaluate(() =>
			window.localStorage.getItem("space-monopoly:graphics"),
		);
		expect(stored).toBe("classic");

		// Reload — resume the saved match and check the choice survived.
		await page.reload();
		await expect(page.getByTestId("resume-dialog")).toBeVisible();
		await page.getByTestId("resume-game-button").click();
		await waitForSeam(page);
		await expect(page.getByTestId("graphics-toggle")).toContainText("Classic");
		expect(await canvasCount(page)).toBe(0);

		// Flip back on for the remaining tests.
		await page.getByTestId("graphics-toggle").click();
		await expect(page.getByTestId("graphics-toggle")).toContainText("Enhanced");
		expect(errors).toEqual([]);
	});

	test("mid-game toggling switches layers without losing game state", async ({ page }) => {
		const errors = watchErrors(page);

		await launchNewMatch(page, 2);

		// Play one roll so the match has real non-trivial state.
		await setPosition(page, 0, 2);
		await setDice(page, 1, 2); // 3 → land on 5 (Mars, unowned)
		await rollAndSettle(page);
		await pass(page); // dismiss the purchase prompt → clean mid-game state
		const before = await seamState(page);

		// Toggle between modes while the match is mid-progress.
		const toggle = page.getByTestId("graphics-toggle");
		await toggle.click(); // enhanced → classic
		expect(await canvasCount(page)).toBe(0);
		await toggle.click(); // classic → enhanced
		expect(await canvasCount(page)).toBe(1);
		await expect(page.getByTestId("graphics-toggle")).toContainText("Enhanced");

		// No game state may leak or be reset.
		const after = await seamState(page);
		expect(after.currentPlayerIndex).toBe(before.currentPlayerIndex);
		expect(after.turnNumber).toBe(before.turnNumber);
		expect(after.players.map((p) => p.position)).toEqual(before.players.map((p) => p.position));
		expect(after.players.map((p) => p.credits)).toEqual(before.players.map((p) => p.credits));
		expect(after.log.length).toBe(before.log.length);

		// The board still functions after the toggles — the match stays playable.
		await endTurnAndSettle(page);
		await setDice(page, 6, 6);
		const settled = await rollAndSettle(page);
		expect(settled.players[1].position).not.toBe(after.players[1].position);

		expect(errors).toEqual([]);
	});

	test("honors prefers-reduced-motion: classic default, no canvas, instant moves", async ({
		page,
	}) => {
		const errors: string[] = [];
		page.on("pageerror", (err) => errors.push(err.message));
		page.on("console", (msg) => {
			if (msg.type() === "error") errors.push(msg.text());
		});

		await page.emulateMedia({ reducedMotion: "reduce" });
		await launchNewMatch(page, 2);

		// Default is Classic HUD and the toggle is visibly locked.
		const toggle = page.getByTestId("graphics-toggle");
		await expect(toggle).toContainText("Classic");
		await expect(toggle).toBeDisabled();
		expect(await canvasCount(page)).toBe(0);

		// Movement still works instantly (no token animation).
		await setPosition(page, 0, 2);
		await setDice(page, 1, 2);
		const settled = await rollAndSettle(page);
		expect(settled.players[0].position).toBe(5);
		expect(await page.getByTestId("ship-token-0").getAttribute("data-pos")).toBe("5");

		expect(errors).toEqual([]);
	});

	test("renders enhanced wormhole warp effects on 7→21 warp", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await toggleToEnhanced(page);

		await setPosition(page, 0, 5);
		await setDice(page, 1, 1); // 2 → land on 7 (Wormhole Alpha)

		await page.evaluate(() => {
			void window.__SPACE_MONOPOLY__?.roll();
		});
		await page.waitForSelector('[data-testid="warp-streak"]', { state: "visible", timeout: 5000 });

		await page.waitForFunction(() => !window.__SPACE_MONOPOLY__?.isAnimating());
		const settled = await seamState(page);
		expect(settled.players[0].position).toBe(21); // Warped Alpha → Beta

		expect(errors).toEqual([]);
	});

	test("renders the Black Hole vortex while a ship is trapped", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await toggleToEnhanced(page);

		await setPosition(page, 0, 11);
		await setDice(page, 1, 2); // 3 → land on 14 (Black Hole)
		const settled = await rollAndSettle(page);

		expect(settled.players[0].position).toBe(14);
		expect(settled.players[0].inBlackHole).toBe(true);
		await expect(page.getByTestId("blackhole-vortex")).toBeVisible();

		expect(errors).toEqual([]);
	});

	test("renders the enhanced Earth grant badge with +200 CR", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await toggleToEnhanced(page);

		await setPosition(page, 0, 26);
		await setDice(page, 1, 1); // 2 → wrap to 0 (Earth)

		await page.evaluate(() => {
			void window.__SPACE_MONOPOLY__?.roll();
		});
		await page.waitForSelector('[data-testid="earth-grant-float"]', {
			state: "visible",
			timeout: 5000,
		});
		await expect(page.getByTestId("earth-grant-float")).toContainText("+200 CR");

		await page.waitForFunction(() => !window.__SPACE_MONOPOLY__?.isAnimating());
		const settled = await seamState(page);
		expect(settled.players[0].position).toBe(0);

		expect(errors).toEqual([]);
	});

	test("switching modes mid-animation tears down cleanly with zero errors", async ({ page }) => {
		const errors = watchErrors(page);
		await launchNewMatch(page, 2);
		await toggleToEnhanced(page);

		// A warp recipe — long path, no dialog, keeps the animation running a moment.
		await setPosition(page, 0, 5);
		await setDice(page, 1, 1); // 2 → land on 7 (Wormhole Alpha)
		await page.evaluate(() => {
			void window.__SPACE_MONOPOLY__?.roll();
		});

		// Flip modes mid-animation — the teardown must not crash or mis-place state.
		await page.getByTestId("graphics-toggle").click();
		await page.getByTestId("graphics-toggle").click();

		await page.waitForFunction(() => !window.__SPACE_MONOPOLY__?.isAnimating());
		const settled = await seamState(page);
		expect(settled.players[0].position).toBe(21);
		expect(await canvasCount(page)).toBe(1);

		// Toggle back and forth, then start a fresh match — backdrop must unmount.
		await page.getByTestId("graphics-toggle").click();
		await page.getByTestId("graphics-toggle").click();
		await page.getByTestId("graphics-toggle").click();
		await expect(page.getByTestId("graphics-toggle")).toContainText("Classic");
		expect(await canvasCount(page)).toBe(0);

		expect(errors).toEqual([]);
	});
});
