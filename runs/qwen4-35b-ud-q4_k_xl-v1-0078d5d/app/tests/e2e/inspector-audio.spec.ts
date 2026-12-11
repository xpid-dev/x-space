import { expect, type Page, test } from "@playwright/test";

const MUTE_KEY = "space-monopoly:muted";

interface TrackedErrors {
	errors: string[];
}

function trackErrors(page: Page): TrackedErrors {
	const tracked: TrackedErrors = { errors: [] };
	page.on("pageerror", (err) => tracked.errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") tracked.errors.push(msg.text());
	});
	return tracked;
}

async function loadGame(page: Page): Promise<TrackedErrors> {
	const tracked = trackErrors(page);
	await page.goto("/");
	await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);
	await expect(page.getByTestId("game-board")).toBeVisible();
	return tracked;
}

function tile(page: Page, index: number) {
	return page.locator(`[data-space-index="${index}"]`);
}

test.describe("Property Inspector", () => {
	test("clicking a developed tile shows rent table, upgrade costs and owner", async ({ page }) => {
		const { errors } = await loadGame(page);

		// Mercury (index 1, 60¢): base 6 / 18 / 45 / 90, outpost costs 30¢, starbase 60¢.
		await page.evaluate(() => {
			window.__SPACE_MONOPOLY__.setOwnership(0, 1, { outposts: 1 });
		});
		await tile(page, 1).click();

		const inspector = page.getByTestId("property-inspector");
		await expect(inspector).toBeVisible();
		await expect(inspector).toHaveAttribute("data-space-index", "1");
		await expect(inspector).toContainText("Mercury");
		await expect(inspector).toContainText("Player 1");

		// Full rent table with the active tier (1 Outpost → 18¢) highlighted.
		const rentTable = inspector.getByTestId("rent-table");
		await expect(rentTable).toContainText("6¢");
		await expect(inspector.locator('[data-rent-tier="1 Outpost"]')).toHaveAttribute(
			"data-active",
			"true",
		);
		await expect(inspector.locator('[data-rent-tier="1 Outpost"]')).toContainText("18¢");
		await expect(inspector.locator('[data-rent-tier="Starbase"]')).toContainText("90¢");

		// Upgrade costs & owner rent line.
		await expect(inspector.getByTestId("upgrade-costs")).toContainText("30¢");
		await expect(inspector.getByTestId("upgrade-costs")).toContainText("60¢");
		await expect(inspector.getByTestId("inspector-rent")).toContainText("60¢ · 18¢");
		expect(errors).toEqual([]);
	});

	test("shows unclaimed status and special-space info for other tiles", async ({ page }) => {
		const { errors } = await loadGame(page);

		// The Moon (27) is the premium unclaimed world.
		await tile(page, 27).click();
		await expect(page.getByTestId("property-inspector")).toContainText("The Moon");
		await expect(page.getByTestId("property-inspector")).toContainText("Unclaimed");
		await page.getByTestId("inspector-close-button").click();
		await expect(page.getByTestId("property-inspector")).toBeHidden();

		// Earth (0) explains the Mission Grant.
		await tile(page, 0).click();
		await expect(page.getByTestId("property-inspector")).toContainText("200¢ Mission Grant");
		await page.keyboard.press("Escape");
		await expect(page.getByTestId("property-inspector")).toBeHidden();
		expect(errors).toEqual([]);
	});

	test("opens and closes without disrupting the active turn", async ({ page }) => {
		const { errors } = await loadGame(page);
		const before = await page.evaluate(() => JSON.stringify(window.__SPACE_MONOPOLY__.getState()));

		await tile(page, 10).click();
		await expect(page.getByTestId("property-inspector")).toBeVisible();
		await page.getByTestId("inspector-close-button").click();
		await expect(page.getByTestId("property-inspector")).toBeHidden();

		// State is untouched and the turn flow still works.
		const after = await page.evaluate(() => JSON.stringify(window.__SPACE_MONOPOLY__.getState()));
		expect(JSON.parse(after)).toEqual(JSON.parse(before));

		await page.evaluate(() => window.__SPACE_MONOPOLY__.setDiceQueue([1, 2]));
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("hud")).toHaveAttribute("data-phase", "end");
		// Landing on unclaimed Andromeda opens the purchase prompt — decline it.
		await expect(page.getByTestId("purchase-dialog")).toBeVisible();
		await page.getByTestId("pass-button").click();
		await page.getByTestId("end-turn-button").click();
		const state = await page.evaluate(() => window.__SPACE_MONOPOLY__.getState());
		expect(state.currentPlayerIndex).toBe(1);
		expect(errors).toEqual([]);
	});
});

test.describe("Mute / Unmute toggle", () => {
	test("toggles sound effects and persists the preference across reloads", async ({ page }) => {
		const { errors } = await loadGame(page);

		const toggle = page.getByTestId("mute-toggle");
		await expect(toggle).toHaveAttribute("data-muted", "false");
		await expect(toggle).toHaveAttribute("aria-pressed", "true");

		await toggle.click();
		await expect(toggle).toHaveAttribute("data-muted", "true");
		await expect(toggle).toHaveAttribute("aria-pressed", "false");
		await expect
			.poll(() => page.evaluate((key) => window.localStorage.getItem(key), MUTE_KEY))
			.toBe("1");

		await page.reload();
		await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);
		await expect(page.getByTestId("mute-toggle")).toHaveAttribute("data-muted", "true");

		await page.getByTestId("mute-toggle").click();
		await expect(page.getByTestId("mute-toggle")).toHaveAttribute("data-muted", "false");
		await expect
			.poll(() => page.evaluate((key) => window.localStorage.getItem(key), MUTE_KEY))
			.toBe("0");
		expect(errors).toEqual([]);
	});

	test("gameplay with audio active produces no errors", async ({ page }) => {
		const { errors } = await loadGame(page);

		// First gesture primes the AudioContext, then the roll fires dice/step SFX.
		// 3+4 lands on Wormhole Alpha, warping to Beta — no purchase prompt.
		await page.evaluate(() => window.__SPACE_MONOPOLY__.setDiceQueue([3, 4]));
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("hud")).toHaveAttribute("data-dice", "3-4");
		await expect(page.getByTestId("hud")).toHaveAttribute("data-phase", "end");
		await expect(tile(page, 21)).toHaveAttribute("data-players", "0");
		await page.getByTestId("end-turn-button").click();
		expect(errors).toEqual([]);
	});
});
