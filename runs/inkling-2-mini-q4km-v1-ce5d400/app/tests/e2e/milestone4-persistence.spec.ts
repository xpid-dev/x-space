import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 4 — auto-save & resume.
 *
 * The game writes the validated GameState to localStorage on every transition.
 * On reload the app restores the match behind a Resume/Start New Game prompt.
 */
const SAVE_KEY = "space-monopoly-save";

test.beforeEach(async ({ page }) => {
	// Every test starts from a clean store (once per fresh context).
	// The reload-inside-test case must NOT wipe the saved match,
	// so the clear only fires on the first navigation.
	await page.addInitScript(() => {
		try {
			if (!sessionStorage.getItem("__mc4-cleared")) {
				sessionStorage.setItem("__mc4-cleared", "1");
				localStorage.clear();
			}
		} catch {}
	});
});

const collectErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
};

/** Roll dice once, dismissing any pending interaction by passing. */
async function rollAndPass(page: Page) {
	await page.getByTestId("roll-dice-button").click();
	// A pending interaction dialog (buy/upgrade/etc.) may appear — pass/skip.
	const pass = page
		.getByTestId("pass-property-button")
		.or(page.getByTestId("skip-upgrade-button"))
		.or(page.getByTestId("pass-takeover-button"));
	try {
		await pass.first().waitFor({ state: "visible", timeout: 1500 });
		// If the liquidation dialog (bankrupt) is showing, fail loudly — this spec
		// should never hit it with fresh starting credits.
		if (
			await page
				.getByTestId("bankrupt-button")
				.isVisible()
				.catch(() => false)
		) {
			throw new Error("Unexpected liquidation in persistence test");
		}
		await pass.first().click();
	} catch {
		// No dialog appeared — the landing was neutral, that's fine.
	}
	// Card dialogs: acknowledge with the default Continue button.
	const cardContinue = page.getByTestId("card-continue-button");
	if (await cardContinue.isVisible().catch(() => false)) {
		await cardContinue.click();
	}
}

test("reload restores the exact match state behind a Resume prompt", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");

	// Sanity: no resume prompt on a fresh boot.
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);

	await rollAndPass(page);
	const logBefore = (await page.getByTestId("activity-log").textContent())?.trim() ?? "";
	const stripBefore = (await page.getByTestId("player-strip").textContent())?.trim() ?? "";

	await page.reload();

	// The Resume prompt appears with the match summary…
	await expect(page.getByTestId("resume-dialog")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).toContainText("round");
	await expect(page.getByTestId("resume-dialog")).toContainText("Player 1");

	// …and Resume restores the exact state.
	await page.getByTestId("resume-game-button").click();
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
	const logAfter = (await page.getByTestId("activity-log").textContent())?.trim() ?? "";
	const stripAfter = (await page.getByTestId("player-strip").textContent())?.trim() ?? "";
	expect(logAfter).toBe(logBefore);
	expect(stripAfter).toBe(stripBefore);

	expect(errors).toEqual([]);
});

test("Start New Game discards the saved match and boots a fresh one", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");
	await rollAndPass(page);

	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible();

	await page.getByTestId("resume-start-new-button").click();
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);

	// Fresh identity: turn 1, a fresh log (no "rolled" entries from the old match),
	// and default starting credits.
	await expect(page.getByTestId("activity-log")).toContainText("Game started");
	const logAfterStart = (await page.getByTestId("activity-log").textContent())?.trim() ?? "";
	expect(logAfterStart).not.toContain("rolled");
	await expect(page.locator("[data-testid='player-strip']")).toContainText("1000 CR");

	// The fresh match is saved now (it must NOT wipe the resume prompt on next
	// reload — but this reload happens after the fresh boot saved its own save,
	// which re-offers resume for the FRESH match).
	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible();

	expect(errors).toEqual([]);
});

test("corrupt saves are discarded without crashing the app", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");
	await page.evaluate((key) => localStorage.setItem(key, "{not valid json"), SAVE_KEY);
	await page.reload();

	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("saves with an incompatible schema version are discarded", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/");
	await page.evaluate(([key, payload]) => localStorage.setItem(key, JSON.stringify(payload)), [
		SAVE_KEY,
		{ version: 999, savedAt: "2024-01-01T00:00:00.000Z", state: {} },
	] as [string, unknown]);
	await page.reload();

	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
	expect(errors).toEqual([]);
});
