import { expect, type Page, test } from "@playwright/test";

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startGame(page: Page, dice: string): Promise<void> {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toBeVisible();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

async function settle(page: Page): Promise<void> {
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

async function setGraphics(
	toggle: ReturnType<Page["getByTestId"]>,
	pressed: string,
): Promise<void> {
	if ((await toggle.getAttribute("aria-pressed")) !== pressed) {
		await toggle.click();
	}
	await expect(toggle).toHaveAttribute("aria-pressed", pressed);
}

// QA-1 regression: in Enhanced the starfield must be visible — a real
// frame around the grid plus translucent tiles, not a canvas fully
// occluded by an opaque 100%-fill board. Callers must ensure Enhanced
// is active (this must not be gated on the initial/default mode, or
// it is skipped on capable desktops where the default is Enhanced).
async function assertEnhancedFrame(page: Page): Promise<void> {
	const frame = await page.evaluate(() => {
		const root = document.querySelector<HTMLElement>(".board-root");
		const tile = document.querySelector<HTMLElement>(".tile");
		if (!root || !tile) return null;
		// Chromium serializes color-mix as "color(srgb … / 0.72)" (not
		// rgba(...)), so extract the alpha numerically either way.
		const bg = getComputedStyle(tile).backgroundColor;
		const alpha =
			bg.match(/rgba\([^)]*,\s*(\d*\.?\d+)\)$/)?.[1] ?? bg.match(/\/\s*(\d*\.?\d+)\)$/)?.[1];
		return {
			padding: parseFloat(getComputedStyle(root).paddingLeft),
			alpha: alpha === undefined ? null : Number(alpha),
		};
	});
	expect(frame).not.toBeNull();
	if (!frame) return;
	expect(frame.padding).toBeGreaterThanOrEqual(12);
	expect(frame.alpha).not.toBeNull();
	expect(frame.alpha).toBeGreaterThan(0);
	expect(frame.alpha).toBeLessThan(1);
}

test("toggling Graphics Mode mid-game preserves state and persists", async ({ page }) => {
	const errors = await trackErrors(page);
	await startGame(page, "2,3,1,2");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	if (
		await page
			.getByTestId("pass-property")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("pass-property").click();
		// Passing now opens an Orbital Auction: drop out until it closes.
		while (
			await page
				.getByTestId("auction-drop")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("auction-drop").click();
		}
		await settle(page);
	}
	await expect(page.locator('[data-index="5"] [data-player="p0"]')).toHaveCount(1);
	const logBefore = await page.getByTestId("dispatch-log").textContent();

	const toggle = page.getByTestId("graphics-toggle");
	const initialPressed = await toggle.getAttribute("aria-pressed");
	const initialCanvas = await page.locator("canvas.starfield").count();
	expect(initialCanvas).toBe(initialPressed === "true" ? 1 : 0);

	// Toggle to the opposite mode.
	await toggle.click();
	const expectedPressed = initialPressed === "true" ? "false" : "true";
	await expect(toggle).toHaveAttribute("aria-pressed", expectedPressed);
	await expect(page.locator("canvas.starfield")).toHaveCount(expectedPressed === "true" ? 1 : 0);
	// Game state untouched.
	await expect(page.locator('[data-index="5"] [data-player="p0"]')).toHaveCount(1);
	await expect(page.getByRole("button", { name: "END TURN" })).toBeVisible();
	await expect.poll(() => page.getByTestId("dispatch-log").textContent()).toBe(logBefore);
	const stored = await page.evaluate(() => window.localStorage.getItem("x-space:graphics:v1"));
	expect(stored).toBe(expectedPressed === "true" ? "enhanced" : "classic");

	// QA-1 regression: force Enhanced regardless of the initial/default
	// mode (capable desktops default to Enhanced, so toggling once lands
	// in Classic and a guard on expectedPressed would skip this), assert
	// the visible frame, then restore the toggled mode for the checks below.
	await setGraphics(toggle, "true");
	await expect(page.locator("canvas.starfield")).toHaveCount(1);
	await assertEnhancedFrame(page);
	await setGraphics(toggle, expectedPressed);
	await expect(page.locator("canvas.starfield")).toHaveCount(expectedPressed === "true" ? 1 : 0);
	const storedAfterRestore = await page.evaluate(() =>
		window.localStorage.getItem("x-space:graphics:v1"),
	);
	expect(storedAfterRestore).toBe(expectedPressed === "true" ? "enhanced" : "classic");

	// Synthetic visibilitychange must not error or duplicate the canvas.
	await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
	await expect(page.locator("canvas.starfield")).toHaveCount(expectedPressed === "true" ? 1 : 0);

	// Preference survives reload (via resume).
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(toggle).toHaveAttribute("aria-pressed", expectedPressed);
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });
	test("defaults to Classic and the toggle cannot enable heavy effects", async ({ page }) => {
		const errors = await trackErrors(page);
		await startGame(page, "2,3");
		const toggle = page.getByTestId("graphics-toggle");
		await expect(toggle).toHaveAttribute("aria-pressed", "false");
		await expect(page.locator("canvas.starfield")).toHaveCount(0);
		await toggle.click();
		// Preference flips, but reduced motion keeps the effective mode classic.
		await expect(page.locator("canvas.starfield")).toHaveCount(0);
		await expect(page.locator("[data-graphics-mode]")).toHaveAttribute(
			"data-graphics-mode",
			"classic",
		);
		// Roll settles to observable state.
		await page.getByRole("button", { name: "ROLL DICE" }).click();
		await settle(page);
		await expect(page.locator('[data-index="5"] [data-player="p0"]')).toHaveCount(1);
		expect(errors).toEqual([]);
	});
});
