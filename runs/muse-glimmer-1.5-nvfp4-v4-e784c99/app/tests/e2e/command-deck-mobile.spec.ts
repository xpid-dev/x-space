import { expect, test } from "@playwright/test";

// QA-1 regression: at 390x844 the fixed-height board clipped the Command
// Deck — NEW GAME and the dispatch log sat below a non-scrolling viewport.
// The page must scroll to them, and the deck itself must not overflow.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("mobile deck scrolls to NEW GAME and the dispatch log", async ({ page }) => {
	await page.goto("/?dice=1,1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("command-deck")).toBeVisible();

	const fit = await page.evaluate(() => {
		const deck = document.querySelector('[data-testid="command-deck"]');
		const log = document.querySelector('[data-testid="dispatch-log"]');
		if (!deck || !log) return null;
		return {
			deckClientH: deck.clientHeight,
			deckScrollH: deck.scrollHeight,
			logClientH: log.clientHeight,
			docScrollH: document.documentElement.scrollHeight,
			innerH: window.innerHeight,
		};
	});
	expect(fit).not.toBeNull();
	expect(fit!.deckScrollH).toBeLessThanOrEqual(fit!.deckClientH + 1);
	expect(fit!.logClientH).toBeGreaterThanOrEqual(40);
	// Reachable by scrolling (or already in view): the page must be scrollable.
	expect(fit!.docScrollH).toBeGreaterThan(fit!.innerH);

	const newGame = page.getByRole("button", { name: "NEW GAME" });
	await newGame.scrollIntoViewIfNeeded();
	await expect(newGame).toBeVisible();
	const box = await newGame.evaluate((el) => {
		const r = el.getBoundingClientRect();
		return { top: r.top, bottom: r.bottom, innerH: window.innerHeight };
	});
	expect(box.top).toBeGreaterThanOrEqual(0);
	expect(box.bottom).toBeLessThanOrEqual(box.innerH + 1);

	const log = page.getByTestId("dispatch-log");
	await log.scrollIntoViewIfNeeded();
	await expect(log).toBeVisible();
});
