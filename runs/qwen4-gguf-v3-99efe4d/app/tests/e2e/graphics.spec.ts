/**
 * Milestone 5 — Enhanced Graphics E2E.
 *
 * Covers the milestone DoD against the production build at both viewports:
 * - capability-based boot default (asserted machine-independently through the
 *   seam: mode === detectedDefault when no preference is stored),
 * - reduced motion ⇒ Classic HUD, toggle disabled, zero backdrop loops,
 * - mid-game toggling with byte-identical game state and a still-playable
 *   board, preference persistence across reload,
 * - provably clean animation teardown (rafLive/starts-cancels/waapiLive
 *   invariants), and
 * - the three special effects (warp streak, vortex rings, +200 CR badge).
 *
 * Determinism: every wait is a web-first assertion or a settled-seam read —
 * no sleeps, no mid-animation pixel guesses. The boot default is NEVER
 * hardcoded (SwiftShader/CI core counts vary); specs that need Enhanced
 * Visuals flip the toggle through ensureEnhanced().
 */
import { expect, test } from "@playwright/test";
import {
	collectErrors,
	endTurn,
	ensureEnhanced,
	getAnimationStats,
	getGraphicsMode,
	getState,
	roll,
	setPosition,
	startMatch,
} from "./support";

test.describe("graphics mode", () => {
	test("boots at the capability default when no preference is stored", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);
		const info = await getGraphicsMode(page);
		// The truth table itself is unit-tested with an injected env; here we
		// only assert the machine-independent invariant: with no stored
		// preference, the effective mode IS the detected default.
		expect(info.preference).toBeNull();
		expect(info.mode).toBe(info.detectedDefault);
		expect(errors).toEqual([]);
	});

	test("reduced motion forces Classic HUD and disables the toggle", async ({ page }) => {
		const errors = collectErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await startMatch(page);

		const info = await getGraphicsMode(page);
		expect(info.reducedMotion).toBe(true);
		expect(info.mode).toBe("classic");
		expect(info.detectedDefault).toBe("classic");

		// The toggle is visibly disabled (annotated), never a silent no-op.
		const toggle = page.getByTestId("graphics-toggle");
		await expect(toggle).toBeDisabled();
		await expect(toggle).toHaveAttribute("data-reduced-motion", "true");

		// No heavy layer: no backdrop canvas, no effects layer, zero rAF loops.
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		await expect(page.getByTestId("effects-layer")).toHaveCount(0);

		// The baseline game still plays — movement snaps instantly under RM.
		await roll(page, 0, 1, 1, "2");
		const stats = await getAnimationStats(page);
		expect(stats.rafLive).toBe(0);
		expect(stats.waapiLive).toBe(0);
		expect(errors).toEqual([]);
	});

	test("toggles mid-game without touching game state", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);
		await roll(page, 0, 1, 2, "3");
		// Dismiss any landing dialog and hand the clock over (dialog overlays
		// block HUD clicks — the toggle is only touched on a settled board).
		await endTurn(page);

		const before = await getState(page);
		expect(before).not.toBeNull();
		const info = await getGraphicsMode(page);
		const toggle = page.getByTestId("graphics-toggle");

		// Flip away from the current mode; the canvas layer follows.
		await toggle.click();
		const flipped = info.mode === "classic" ? "enhanced" : "classic";
		await expect(toggle).toHaveAttribute("data-mode", flipped);
		if (flipped === "enhanced") {
			await expect(page.getByTestId("space-backdrop")).toBeVisible();
			await expect(page.getByTestId("effects-layer")).toBeVisible();
		} else {
			await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
			await expect(page.getByTestId("effects-layer")).toHaveCount(0);
		}

		// Flip back — and the match is byte-identical: no state was lost.
		await toggle.click();
		await expect(toggle).toHaveAttribute("data-mode", info.mode);
		expect(await getState(page)).toEqual(before);

		// The board still plays after the round trip.
		await roll(page, 1, 1, 1, "2");
		expect(errors).toEqual([]);
	});

	test("persists the graphics preference across reload", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);
		// Flip the toggle until the preference is EXPLICITLY enhanced — the
		// boot default may already be enhanced via capability detection, in
		// which case no preference exists yet (at most two flips: the first
		// stores the opposite of the current effective mode).
		const toggle = page.getByTestId("graphics-toggle");
		for (let i = 0; i < 2; i += 1) {
			const info = await getGraphicsMode(page);
			if (info.preference === "enhanced") break;
			await toggle.click();
		}
		await expect(toggle).toHaveAttribute("data-mode", "enhanced");
		expect((await getGraphicsMode(page)).preference).toBe("enhanced");

		await page.reload();
		// Reload lands on Setup (the M4 resume prompt) — the preference is
		// independent of the match save and applies at boot.
		await expect(page.getByTestId("launch-button")).toBeVisible();
		const info = await getGraphicsMode(page);
		expect(info.preference).toBe("enhanced");
		expect(info.mode).toBe("enhanced");
		expect(await page.evaluate(() => localStorage.getItem("x-space.graphics.v1"))).toBe("enhanced");
		expect(errors).toEqual([]);
	});

	test("animation teardown leaves zero live loops at every step", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);
		await ensureEnhanced(page);

		// Enhanced: exactly one backdrop rAF loop.
		await expect
			.poll(async () => (await getAnimationStats(page)).rafLive, { timeout: 5000 })
			.toBe(1);

		const toggle = page.getByTestId("graphics-toggle");
		// Classic: the loop is gone and every start is mirrored by a cancel.
		await toggle.click();
		await expect
			.poll(async () => (await getAnimationStats(page)).rafLive, { timeout: 5000 })
			.toBe(0);
		let stats = await getAnimationStats(page);
		expect(stats.rafStarts).toBe(stats.rafCancels);
		expect(stats.waapiLive).toBe(0);

		// Re-enhance and back: toggling never accumulates orphaned loops.
		await toggle.click();
		await expect
			.poll(async () => (await getAnimationStats(page)).rafLive, { timeout: 5000 })
			.toBe(1);
		await toggle.click();
		await expect
			.poll(async () => (await getAnimationStats(page)).rafLive, { timeout: 5000 })
			.toBe(0);
		stats = await getAnimationStats(page);
		expect(stats.rafStarts).toBe(stats.rafCancels);

		// Leaving the board (unmount path — same teardown a new game runs)
		// keeps the invariant: zero live loops, zero orphans.
		await page.reload();
		await expect(page.getByTestId("launch-button")).toBeVisible();
		const afterUnmount = await getAnimationStats(page);
		expect(afterUnmount.rafLive).toBe(0);
		expect(afterUnmount.rafStarts).toBe(afterUnmount.rafCancels);
		expect(afterUnmount.waapiLive).toBe(0);
		expect(errors).toEqual([]);
	});
});

test.describe("special effects (Enhanced Visuals)", () => {
	test("wormhole warp fires a hyperspace streak and arrival flash", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);
		await ensureEnhanced(page);
		// Mars (5) + 1+1 lands on Wormhole Alpha (7) → warp to Beta (21).
		await setPosition(page, 0, 5);
		await roll(page, 0, 1, 1, "21");
		await expect(page.getByTestId("fx-warp-streak")).toBeVisible();
		await expect(page.getByTestId("fx-warp-flash")).toBeVisible();
		await endTurn(page);
		expect(errors).toEqual([]);
	});

	test("black hole pull fires the event-horizon vortex", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);
		await ensureEnhanced(page);
		// Jupiter (12) + 1+1 lands on the Black Hole (14) and is trapped.
		await setPosition(page, 0, 12);
		await roll(page, 0, 1, 1, "14");
		await expect(page.getByTestId("fx-vortex-ring").first()).toBeVisible();
		await endTurn(page);
		expect(errors).toEqual([]);
	});

	test("earth flyby raises the floating +200 CR badge", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);
		await ensureEnhanced(page);
		// Orbital Gateway (26) + 2+2 passes Earth → Mission Grant +200.
		await setPosition(page, 0, 26);
		await roll(page, 0, 2, 2, "2");
		const badge = page.getByTestId("fx-badge");
		await expect(badge).toBeVisible();
		await expect(badge).toHaveText("+200 CR");
		await endTurn(page);
		const state = await getState(page);
		expect(state?.players[0]?.credits).toBe(1700);
		expect(errors).toEqual([]);
	});
});
