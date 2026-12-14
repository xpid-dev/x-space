/**
 * Reduced-motion E2E coverage (docs/6-milestone-graphics.md §4 + the M5
 * acceptance bar: "reduced-motion → all Enhanced Visuals effects disabled").
 *
 * Playwright emulates `prefers-reduced-motion: reduce` for this whole file.
 * The spec proves the two halves of the rule:
 *  1. the capability probe DEFAULTS such a device to the flat Classic HUD;
 *  2. even a manually FORCED Enhanced choice renders zero animations —
 *     no canvas loop, no token glide, no flyby/warp/vortex effects.
 * Determinism rules are the file-wide ones (seam-driven setup, no Math.random
 * patching, idle probes instead of sleeps).
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	// eslint-disable-next-line @typescript-eslint/no-empty-interface -- the biome override for interfaces is off
	interface Window {
		__SM?: TestApi;
	}
}

test.use({ reducedMotion: "reduce" }); // Playwright emulates prefers-reduced-motion: reduce

/** Tracks console/page errors for the whole test (the acceptance bar is zero). */
function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

const graphicsSnapshot = (page: Page) =>
	page.evaluate(() => (window.__SM ? window.__SM.graphics() : undefined));

/**
 * An animation object counts as an EFFECT when it is long (> 250 ms — the
 * whole Enhanced glide/sweep class) or infinite. The board's chrome keeps
 * 0.01 ms guard-cratered micro-transitions and ≤150 ms entry animations; those
 * are standard UI, not motion effects, and stay under the bar.
 */

/** Waits until `token-p<index>` SETTLED at `space`: settled data-space AND no long/infinite effects on it. */
async function settleToken(page: Page, playerIndex: number, space: number): Promise<void> {
	await page.waitForFunction(
		([index, destination]) => {
			const token = document.querySelector<HTMLElement>(`[data-testid="token-p${index}"]`);
			if (!token) return false;
			return (
				token.dataset.space === String(destination) &&
				token.getAnimations().every((a) => {
					const t = a.effect?.getTiming() as Record<string, unknown>;
					return (t?.duration as number) <= 250 && t?.iterations !== Infinity;
				})
			);
		},
		[playerIndex, space] as [number, number],
	);
}

/**
 * Count of long/infinite animations PLAYING on the token elements (the
 * reduced-motion acceptance probe, scoped like `audio.spec`'s waitForAllIdle:
 * dialog/prompt chrome is standard UI and excluded). A board honoring
 * `prefers-reduced-motion` must stay at ZERO — during the fly (first sample,
 * proving the teleport) and once settled (second sample, proving nothing
 * leaked). An Enhanced-glide violation (step or chord, ~700 ms) would be
 * caught by both samples.
 */
async function longEffects(page: Page): Promise<number> {
	return page.evaluate(() => {
		const isEffect = (a: Animation) => {
			const t = a.effect?.getTiming() as Record<string, unknown>;
			return (t?.duration as number) > 250 || t?.iterations === Infinity;
		};
		let n = 0;
		for (const t of document.querySelectorAll('[data-testid^="token-p"]')) {
			n += Array.from(t.getAnimations()).filter(isEffect).length;
		}
		return n;
	});
}

test("reduced motion: the default tier is Classic HUD, and the toggle still offers the choice", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	// ① Capability probe ran before the first render: reduced motion ⇒ default
	//    Classic HUD (the toggle shows the choice and names the motion veto).
	const snap = await graphicsSnapshot(page);
	expect(snap?.reducedMotion).toBe(true);
	expect(snap?.mode).toBe("classic");
	expect(snap?.enhanced).toBe(false);

	// The Settings toggle is present here too (Setup Display section).
	await expect(page.getByTestId("graphics-toggle")).toBeVisible();
	await expect(page.getByTestId("graphics-toggle")).toContainText("Classic HUD");

	expect(errors).toEqual([]);
});

test("reduced motion: forcing Enhanced Visuals still renders ZERO animations (no canvas, no rAF loops, no effects)", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	await page.evaluate(() => window.__SM?.start(2));
	await expect(page.getByTestId("board-screen")).toBeVisible();

	// ② Even a manually FORCED Enhanced choice keeps the board calm while
	//    reduced motion is on: the `graphics.enhanced` veto stays shut.
	await page.evaluate(() => window.__SM?.setGraphics("enhanced"));
	const snap = await graphicsSnapshot(page);
	expect(snap?.mode).toBe("enhanced"); // the raw choice persists…
	expect(snap?.enhanced).toBe(false); // …but nothing enhanced renders
	expect(snap?.activeLoops).toBe(0); // no canvas, no rAF loop

	// A full Earth-crossing move (p0 24 → 6, grant paid) with the motion
	// preference on: the fly TELEPORTS (no glide, no wake) and the +200 CR
	// badge / warp streak / vortex effects never render at all.
	await page.evaluate(() => window.__SM?.place(0, 24));
	await page.evaluate(() => window.__SM?.roll([4, 6]));
	// Sample the TOKEN animation lists DURING the would-be fly: an
	// Enhanced-glide violation (step or chord) would run ~700 ms and be caught
	// by this probe; a reduced-motion board teleports, so it stays at ZERO
	// long effects from the first sample to the last.
	const midFly = await longEffects(page);
	expect(midFly).toBe(0);
	await settleToken(page, 0, 6); // instant re-render at the destination slot
	await expect.poll(() => longEffects(page)).toBe(0); // …and nothing leaked into idle

	await expect(page.locator('[data-fx="flyby"]')).toHaveCount(0);
	await expect(page.locator('[data-fx="warp"]')).toHaveCount(0);
	await expect(page.locator('[data-fx="vortex"]')).toHaveCount(0);
	await expect(page.getByTestId("starfield")).toHaveCount(0); // no canvas layer at all

	const idle = await graphicsSnapshot(page);
	expect(idle?.activeLoops).toBe(0);

	expect(errors).toEqual([]);
});
