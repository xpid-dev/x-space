/**
 * Milestone-4 E2E: autosave → reload → resume, plus graceful reset of corrupt
 * or incompatible saves (docs/5-milestone-polish.md §1). Each match flows
 * through the `?e2e=1` seam; assertions only observe SETTLED state.
 */

import { expect, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	interface Window {
		__SM?: TestApi;
	}
}

/** Must match SAVE_SCHEMA_VERSION/SAVE_KEY in src/lib/stores/persistence.ts. */
const SAVE_KEY = "space-monopoly.save.v4";

function collectErrors(page: import("@playwright/test").Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

test("a mid-match reload offers Resume and replays the EXACT saved position", async ({ page }) => {
	const errors = collectErrors(page);

	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate(() => window.__SM?.start(2));
	await expect(page.getByTestId("board-screen")).toBeVisible();

	// Diverge from a fresh start: park the p0 ship on Jupiter and top its wallet up.
	await page.evaluate(() => {
		window.__SM?.place(0, 12);
		window.__SM?.credit(0, 999);
	});

	// The autosave slot now holds that position; a reload re-reads it on boot.
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await expect(page.getByTestId("new-match")).toBeVisible();

	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();

	// The resumed board IS the saved match — ship parked on Jupiter, wallet at 999.
	await expect(page.locator('[data-testid="token-p0"]')).toHaveAttribute("data-space", "12");
	await expect(page.getByTestId("hud-credits")).toHaveAttribute("data-credits", "999");
	expect(errors).toEqual([]);
});

test("discarding the autosave (New Match) never blocks setting up a fresh match", async ({
	page,
}) => {
	const errors = collectErrors(page);

	await page.goto("/?e2e=1");
	await page.evaluate(() => window.__SM?.start(2));
	await expect(page.getByTestId("board-screen")).toBeVisible();

	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await page.getByTestId("new-match").click();

	// Scrapped save: the Setup panel keeps running with no resume offer anywhere.
	await expect(page.getByTestId("setup-panel")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toBeHidden();
	await page.getByTestId("player-count-4").click();
	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();
	await expect(page.locator('[data-testid^="token-p"]')).toHaveCount(4);
	expect(errors).toEqual([]);
});

test("a corrupt or foreign-version save is silently reset — the app still boots and plays", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// One JSON blob with the CURRENT slot key but a version-mismatched, shape-broken
	// game (exactly the kind of half-write a schema change or crash could leave).
	await page.addInitScript((key: string) => {
		localStorage.setItem(
			key,
			'{"version":999,"savedAt":1,"game":{"players":[],"board":[],"properties":{}}}',
		);
	}, SAVE_KEY);

	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	// No resume offer for garbage — and no console/page error while resetting it.
	await expect(page.getByTestId("resume-prompt")).toBeHidden();
	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();
	expect(errors).toEqual([]);
});
