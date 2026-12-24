import { expect, type Page, test } from "@playwright/test";
import { settleAuction, trackErrors } from "./helpers";

/**
 * Hotseat turn-handoff E2E (Milestone 3): the banner announces the active
 * player at match start and after every End Turn, is announced politely to
 * screen readers, and never collides with the primary buttons — in either
 * the entrance or the settled rest regime (M4 guard: banner-rest-transform-
 * offset).
 */

async function launch(page: Page): Promise<void> {
	await page.goto("/?dice=1,1");
	await expect(page.getByTestId("setup")).toBeVisible();
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/**
 * Bounding-box collision check against every primary control and tile, plus
 * the banner's horizontal center offset from the board center. Edge-
 * adjacency (the banner sits flush against the hud-region boundary at the
 * 12.5% board inset) is not covering: only a real >1.5px intersection on
 * both axes counts.
 */
async function bannerCollisions(
	page: Page,
): Promise<{ offenders: string[]; centerOffset: number }> {
	return page.evaluate(() => {
		const rect = (el: Element): DOMRect => el.getBoundingClientRect();
		const bannerEl = document.querySelector('[data-testid="turn-banner"]') as Element;
		const boardEl = document.querySelector('[data-testid="board"]') as Element;
		const bannerRect = rect(bannerEl);
		const boardRect = rect(boardEl);
		const targets = [
			...document.querySelectorAll(
				'[data-testid="roll"], [data-testid="end-turn"], [data-testid="fuel"]',
			),
			...document.querySelectorAll("[data-tile]"),
		];
		const offenders: string[] = [];
		for (const el of targets) {
			const r = rect(el);
			const ix = Math.min(bannerRect.right, r.right) - Math.max(bannerRect.left, r.left);
			const iy = Math.min(bannerRect.bottom, r.bottom) - Math.max(bannerRect.top, r.top);
			if (ix > 1.5 && iy > 1.5) {
				offenders.push(
					`${el.getAttribute("data-testid") ?? el.getAttribute("data-tile") ?? el.tagName} ix=${ix.toFixed(1)} iy=${iy.toFixed(1)}`,
				);
			}
		}
		return {
			offenders,
			centerOffset: Math.abs(
				bannerRect.left + bannerRect.width / 2 - (boardRect.left + boardRect.width / 2),
			),
		};
	});
}

test("the banner announces the starting pilot and each handoff", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page);

	const banner = page.getByTestId("turn-banner");
	await expect(banner).toBeVisible();
	await expect(banner).toContainText(/Player 1/i);
	await expect(banner).toHaveAttribute("aria-live", "polite");

	// P0 rolls [1,1] → Venus → Pass → End Turn → banner announces Player 2.
	// Milestone 7: the pass opens an auction — settle it (both drops → unowned).
	await page.getByTestId("roll").click();
	await page.getByTestId("pass").click();
	await settleAuction(page);
	await page.getByTestId("end-turn").click();
	await expect(banner).toBeVisible();
	await expect(banner).toContainText(/Player 2/i);
	await expect(banner).toContainText(/your move/i);

	expect(errors).toEqual([]);
});

test("the banner never covers the primary buttons or the board tiles", async ({ page }) => {
	await launch(page);
	await page.getByTestId("roll").click();
	await page.getByTestId("pass").click();
	await settleAuction(page); // Milestone 7: pass opens an auction — settle it.
	await page.getByTestId("end-turn").click();

	const banner = page.getByTestId("turn-banner");
	await expect(banner).toBeVisible();

	// Entrance regime: while the banner-in animation runs.
	const entrance = await bannerCollisions(page);
	expect(entrance.offenders, `banner overlaps: ${entrance.offenders.join(", ")}`).toEqual([]);

	// Rest regime: the 300ms entrance animation must END centered. Without a
	// base transform on .turn-banner the beacon reverts to `transform: none`
	// the instant the keyframes finish and rests half its width right of
	// center — off-screen on mobile, overlapping the top tile row (defect:
	// banner-rest-transform-offset). State-based wait, no timers: poll until
	// the entrance animation reports finished.
	await page.waitForFunction(() => {
		const el = document.querySelector(".turn-banner");
		return el === null || el.getAnimations().every((a) => a.playState === "finished");
	});
	const rest = await bannerCollisions(page);
	expect(rest.offenders, `banner overlaps at rest: ${rest.offenders.join(", ")}`).toEqual([]);
	expect(rest.centerOffset).toBeLessThanOrEqual(2);
});
