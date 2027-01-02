import { expect, test } from "@playwright/test";

// QA-1 regression (tablet): the Command Deck center cell is ~190px wide.
// Standings rows and the ENHANCED / AI-speed row must not clip — every
// balance reads "... CR" and the speed control reads "AI: NORMAL".
test.use({ viewport: { width: 768, height: 1024 } });

test("tablet Command Deck readouts are not clipped", async ({ page }) => {
	await page.goto("/?dice=1,1");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	// Enhanced mode adds board-root padding and narrows the center cell to
	// ~191px — the layout the probe measured. Wait for it before asserting.
	await expect(page.locator("[data-graphics-mode]"), "enhanced mode").toHaveAttribute(
		"data-graphics-mode",
		"enhanced",
	);
	await expect(page.getByTestId("command-deck")).toBeVisible();

	const rows = page.locator(".standing-row");
	await expect(rows.first()).toBeVisible();
	const count = await rows.count();
	expect(count).toBeGreaterThan(0);
	for (let i = 0; i < count; i++) {
		const row = rows.nth(i);
		await expect(row).toContainText("CR");
		const box = await row.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
		expect(box.sw).toBeLessThanOrEqual(box.cw);
		// The final "R" of the balance must be inside the row, not clipped.
		expect((await row.textContent())?.trim().endsWith("CR")).toBe(true);
	}

	const aiSpeed = page.getByTestId("ai-speed-toggle");
	await expect(aiSpeed).toContainText("AI: NORMAL");
	const aiBox = await aiSpeed.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
	expect(aiBox.sw).toBeLessThanOrEqual(aiBox.cw);

	// Compacting the utility rows must not push NEW GAME out of the deck.
	await expect(page.getByRole("button", { name: "NEW GAME" })).toBeVisible();
});
