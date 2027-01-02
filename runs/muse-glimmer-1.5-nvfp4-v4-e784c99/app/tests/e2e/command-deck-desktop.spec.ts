import { expect, test } from "@playwright/test";

// Regression: while the turn-handoff banner reserves height above the deck,
// the deck is too short for every control plus the dispatch log. NEW GAME
// must still lay out inside the deck (not spill into the bottom tile strip),
// even mid-flight immediately after ROLL DICE.
test.use({ viewport: { width: 1440, height: 900 } });

// QA-2 regression: pre-roll at 1440x900 the deck clipped NEW GAME and
// collapsed the dispatch log to 0px (scrollHeight 395 vs clientHeight 354).
// Assert the deck itself never overflows and the log keeps a reserved area.
async function expectDeckFits(page: import("@playwright/test").Page) {
	const fit = await page.evaluate(() => {
		const deck = document.querySelector('[data-testid="command-deck"]');
		const log = document.querySelector('[data-testid="dispatch-log"]');
		const newGame = [...document.querySelectorAll("button")].find(
			(b) => b.textContent.trim() === "NEW GAME",
		);
		if (!deck || !log || !newGame) return null;
		const d = deck.getBoundingClientRect();
		const n = newGame.getBoundingClientRect();
		return {
			deckClientH: deck.clientHeight,
			deckScrollH: deck.scrollHeight,
			logClientH: log.clientHeight,
			newGameInsideDeck: n.bottom <= d.bottom + 1 && n.top >= d.top - 1,
		};
	});
	expect(fit).not.toBeNull();
	expect(fit!.deckScrollH).toBeLessThanOrEqual(fit!.deckClientH + 1);
	expect(fit!.logClientH).toBeGreaterThanOrEqual(40);
	expect(fit!.newGameInsideDeck).toBe(true);
}

test("pre-roll deck fits: NEW GAME inside and dispatch log reserved", async ({ page }) => {
	await page.goto("/?dice=1,1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("turn-handoff")).toBeVisible();
	await expectDeckFits(page);
});

test("4-player deck still fits after the handoff is dismissed", async ({ page }) => {
	await page.goto("/?dice=1,1");
	await page.getByRole("button", { name: "4 PLAYERS" }).click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("turn-handoff")).toBeVisible();
	await page.getByTestId("handoff-dismiss").click();
	await expect(page.getByTestId("turn-handoff")).toBeHidden();
	await expectDeckFits(page);
});

test("NEW GAME stays inside the Command Deck during the handoff", async ({ page }) => {
	await page.goto("/?dice=1,1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByTestId("turn-handoff")).toBeVisible();
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	// Evaluate immediately, before the flight/handoff settle: the deck must
	// already contain NEW GAME in this short-deck state.
	const fits = await page.evaluate(() => {
		const deck = document.querySelector('[data-testid="command-deck"]');
		const newGame = [...document.querySelectorAll("button")].find(
			(b) => b.textContent.trim() === "NEW GAME",
		);
		if (!deck || !newGame) return false;
		return newGame.getBoundingClientRect().bottom <= deck.getBoundingClientRect().bottom + 1;
	});
	expect(fits).toBe(true);
});
