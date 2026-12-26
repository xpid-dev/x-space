import { expect, type Page, test } from "@playwright/test";

/**
 * Regression guard for the setup-screen touch-target floor (QA-1).
 *
 * Runs only under the mobile-chromium project (touch viewport 390x844):
 * every interactive target on the first screen — name inputs, color
 * swatches, icon swatches, Fast-Pace modifier switches, help link, count
 * cards, and the start button — must measure at least 44×44px.
 * The desktop project skips this spec.
 */

async function assertSetupTargets(page: Page, note: string) {
	const report = await page.evaluate(() => {
		const targets: { name: string; w: number; h: number }[] = [];
		const sel =
			"button, [role='button'], a, input, [role='switch'], [role='radio'], [data-slot='switch']";
		for (const el of document.querySelectorAll<HTMLElement>(sel)) {
			if (el.offsetParent === null) continue;
			const r = el.getBoundingClientRect();
			if (r.width === 0 || r.height === 0) continue;
			const name =
				el.getAttribute("aria-label") ||
				el.textContent.trim().slice(0, 32).replace(/\s+/g, " ") ||
				el.tagName.toLowerCase();
			targets.push({ name, w: Math.round(r.width), h: Math.round(r.height) });
		}
		return targets;
	});

	// Sanity: the grid really rendered (2-player case alone ≥ 27 targets).
	expect(
		report.length,
		`${note}: expected a full setup-screen grid, only found ${report.length} targets`,
	).toBeGreaterThanOrEqual(25);
	for (const t of report) {
		expect(t.w, `${note} — "${t.name}" is ${t.w}px wide (< 44px floor)`).toBeGreaterThanOrEqual(44);
		expect(t.h, `${note} — "${t.name}" is ${t.h}px tall (< 44px floor)`).toBeGreaterThanOrEqual(44);
	}
}

test("every setup-screen interactive target meets the ≥44px floor on mobile", async ({ page }) => {
	const viewport = page.viewportSize();
	test.skip(
		!viewport || viewport.width > 560,
		"mobile-viewport floor — skipped on desktop project",
	);

	await page.goto("/?seed=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	// Default 2-player grid.
	await assertSetupTargets(page, "2-player setup screen");

	// Densest grid: 4 players (every swatch/icon/input per card must still pass).
	await page.getByTestId("count-option-4").click();
	await expect(page.getByTestId("player-card-3")).toBeVisible();
	await assertSetupTargets(page, "4-player setup screen");
});
