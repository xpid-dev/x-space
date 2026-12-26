import { expect, test } from "@playwright/test";

// Regression for QA-1/QA-2 (Milestone 4 remediation): Setup used
// `h-dvh overflow-y-auto` on <main>, trapping scroll inside the card so
// document.scrollHeight === innerHeight, window.scrollTo() was a no-op,
// and Launch Match sat below the fold unreachable by page scrolling.
// The fix lets the document scroll (min-h-dvh, no fixed height) and
// compacts the form. These tests pin both halves for every player count.

for (const count of [2, 3, 4] as const) {
	test(`Launch Match is reachable by document scrolling with ${count} players`, async ({
		page,
	}) => {
		await page.goto("/");
		await expect(page.getByTestId("setup-screen")).toBeVisible();
		await page.getByRole("button", { name: String(count), exact: true }).click();

		const launch = page.getByRole("button", { name: /Launch Match/i });

		// The document itself must be able to scroll to Launch Match: either
		// it already fits, or the page has scrollable height beyond the fold.
		// (Pre-fix: scrollHeight === innerHeight for every count/viewport.)
		const metrics = await page.evaluate(() => ({
			scrollHeight: document.documentElement.scrollHeight,
			innerHeight: window.innerHeight,
		}));
		const fitsWithoutScroll = await launch.evaluate((el) => {
			const rect = el.getBoundingClientRect();
			return rect.top >= 0 && rect.bottom <= window.innerHeight;
		});
		expect(metrics.scrollHeight > metrics.innerHeight || fitsWithoutScroll).toBe(true);

		// Scrolling the *page* (window.scrollTo) must bring Launch into view
		// and make it clickable — the exact path QA found broken.
		await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
		await expect(launch).toBeVisible();
		await expect(launch).toBeEnabled();
		const inViewport = await launch.evaluate((el) => {
			const rect = el.getBoundingClientRect();
			return rect.top >= 0 && rect.bottom <= window.innerHeight;
		});
		expect(inViewport).toBe(true);

		await launch.click();
		await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
	});
}

test("all Fast-Pace modifiers are reachable by scrolling", async ({ page }) => {
	await page.goto("/");
	await page.getByRole("button", { name: "4", exact: true }).click();
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	// The third modifier sat below the fold (desktop 4-player capture);
	// it must be visible once the page is scrolled to the bottom.
	await expect(page.getByRole("switch", { name: "Hostile Takeover" })).toBeVisible();
});
