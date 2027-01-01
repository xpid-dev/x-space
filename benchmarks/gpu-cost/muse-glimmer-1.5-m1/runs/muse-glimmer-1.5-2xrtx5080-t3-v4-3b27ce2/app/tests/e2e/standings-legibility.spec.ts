import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

// Regression for QA-2: with 4 players the standings grid used
// repeat(auto-fit, minmax(120px, 1fr)), producing four ~128px cells and
// squeezing each callsign to ~32px ("Van…", "Cas…", "Heli…", "Aeg…") at
// 1440x900 and 768x1024, while 2-player and mobile layouts were fine.
// A fixed 2-column grid must show every callsign in full.
async function assertFourPlayerStandings(page: Page) {
	await page.goto("/");
	await page.getByRole("button", { name: /4 PLAYERS/ }).click();
	await page.getByRole("button", { name: /LAUNCH MISSION/ }).click();
	await expect(page.getByRole("region", { name: "Space Monopoly board, 28 spaces" })).toBeVisible();

	const names = await page.evaluate(() =>
		[...document.querySelectorAll(".standing-name")].map((el) => ({
			text: el.textContent?.trim() ?? "",
			clientWidth: el.clientWidth,
			scrollWidth: el.scrollWidth,
		})),
	);
	expect(names.map((n) => n.text)).toEqual(["Vanguard-1", "Cassini-2", "Helios-3", "Aegis-4"]);
	// No ellipsis clipping: the rendered box must fit the full callsign.
	for (const name of names) {
		expect(name.clientWidth, `callsign ${name.text}`).toBeGreaterThanOrEqual(name.scrollWidth);
	}

	const balances = await page.locator(".standing-cr").allTextContents();
	expect(balances.map((b) => b.trim())).toEqual(["1,500 CR", "1,500 CR", "1,500 CR", "1,500 CR"]);
}

test.describe("desktop 1440x900", () => {
	test.use({ viewport: { width: 1440, height: 900 } });
	test("4-player fleet standings show full callsigns", async ({ page }) => {
		await assertFourPlayerStandings(page);
	});
});

test.describe("tablet 768x1024", () => {
	test.use({ viewport: { width: 768, height: 1024 } });
	test("4-player fleet standings show full callsigns", async ({ page }) => {
		await assertFourPlayerStandings(page);
	});
});
