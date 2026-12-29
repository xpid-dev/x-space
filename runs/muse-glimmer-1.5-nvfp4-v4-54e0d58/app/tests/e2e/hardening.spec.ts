import { expect, test } from "@playwright/test";

/** Milestone 8 hardening probes: no horizontal overflow, no page errors,
 *  and ≥44px touch targets on primary controls at every viewport. */

async function assertNoOverflow(page: import("@playwright/test").Page) {
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
}

async function assertTouchTargets(page: import("@playwright/test").Page, selectors: string[]) {
	for (const selector of selectors) {
		const box = await page.locator(selector).first().boundingBox();
		expect(box, selector).not.toBeNull();
		if (box) {
			expect(box.width, selector).toBeGreaterThanOrEqual(44);
			expect(box.height, selector).toBeGreaterThanOrEqual(44);
		}
	}
}

test("setup screen has no overflow or errors and primary controls are touch-sized", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto("/");
	await expect(page.getByTestId("start-match")).toBeVisible();
	await assertNoOverflow(page);
	await assertTouchTargets(page, [
		'[data-testid="start-match"]',
		'[data-testid="help-from-setup"]',
		'[data-testid="player-name-0"]',
	]);
	expect(errors).toEqual([]);
});

test("setup modifier switches are >=44px touch targets", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByTestId("start-match")).toBeVisible();
	await assertTouchTargets(page, [
		'[data-testid="modifier-quick-start"]',
		'[data-testid="modifier-turn-limit"]',
		'[data-testid="modifier-hostile-takeover"]',
		'[data-testid="graphics-toggle"]',
	]);
});

test("board has no overflow after launch and roll, HUD controls are touch-sized", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto("/?dice=1,2,1,2&deck=no-shuffle");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await assertNoOverflow(page);
	await assertTouchTargets(page, [
		'[data-testid="roll-dice"]',
		'[data-testid="end-turn"]',
		'[data-testid="open-trade"]',
	]);
	await page.getByTestId("roll-dice").click();
	await expect(page.locator('[data-testid="tile-3"]')).toBeVisible();
	await assertNoOverflow(page);
	expect(errors).toEqual([]);
});

test("help screen opens, has no overflow, and closes", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	await page.goto("/");
	await page.getByTestId("help-from-setup").click();
	await expect(page.getByTestId("help-done")).toBeVisible();
	await assertNoOverflow(page);
	await page.getByTestId("help-done").click();
	await expect(page.getByTestId("start-match")).toBeVisible();
	expect(errors).toEqual([]);
});
