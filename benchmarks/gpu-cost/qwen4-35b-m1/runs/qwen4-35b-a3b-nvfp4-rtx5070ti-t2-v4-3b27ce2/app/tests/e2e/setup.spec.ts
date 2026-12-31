import { expect, test } from "@playwright/test";

/**
 * Setup-first entry contract + viewport hygiene at every configured
 * viewport (desktop 1440×900 and mobile 390×844 both run this spec).
 */
test("app opens on the setup screen and launch enters the board", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.locator("[data-setup]")).toBeVisible();
	await expect(page.locator("[data-board]")).toHaveCount(0);

	// Fleet configuration: pick 4 commanders, roster updates, then launch.
	await page.getByRole("radio", { name: /4 COMMANDERS/i }).click();
	await expect(page.locator('[data-seat-count="4"]')).toHaveAttribute("aria-checked", "true");
	await expect(page.getByText("AEGIS-4")).toBeVisible();

	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	await expect(page.locator("[data-player]")).toHaveCount(4);
	expect(errors).toEqual([]);
});

test("zero horizontal overflow on setup and board screens", async ({ page }) => {
	await page.goto("/?testSeed=3");
	const setupFits = await page.evaluate(
		() => document.documentElement.scrollWidth <= window.innerWidth,
	);
	expect(setupFits).toBe(true);

	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator("[data-board]")).toBeVisible();
	const boardFits = await page.evaluate(
		() => document.documentElement.scrollWidth <= window.innerWidth,
	);
	expect(boardFits).toBe(true);
});

test("fleet roster stays fully legible at 3 and 4 commanders", async ({ page }) => {
	// QA-1 regression: at 390×844 the old per-seat column grid squeezed
	// callsigns to ellipsized slivers and truncated the reserve line.
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));

	await page.goto("/");
	const expectedNames = ["VANGUARD-1", "CASSINI-2", "HELIOS-3", "AEGIS-4"];
	for (const count of [3, 4]) {
		await page.getByRole("radio", { name: new RegExp(`${String(count)} COMMANDERS`, "i") }).click();
		const names = page.locator("[data-seat-name]");
		await expect(names).toHaveCount(count);
		const nameTexts = (await names.allTextContents()).map((text) => text.trim());
		expect(nameTexts).toEqual(expectedNames.slice(0, count));
		for (const [index, name] of (await names.all()).entries()) {
			const clipped = await name.evaluate((node) => node.scrollWidth > node.clientWidth + 1);
			expect(clipped, `callsign ${nameTexts[index]} is clipped`).toBe(false);
		}
		const reserves = page.locator("[data-seat-reserve]");
		await expect(reserves).toHaveCount(count);
		for (const reserve of await reserves.all()) {
			const clipped = await reserve.evaluate((node) => node.scrollWidth > node.clientWidth + 1);
			expect(clipped, "CR reserve line is clipped").toBe(false);
		}
	}
	expect(errors).toEqual([]);
});
