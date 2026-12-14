import { expect, test } from "@playwright/test";
import {
	expectShipAt,
	fxLoopCount,
	GRAPHICS_KEY,
	openSetup,
	roll,
	startGameSeam,
	trackErrors,
} from "./helpers";

test.use({ reducedMotion: "reduce" });

test("prefers-reduced-motion: moves settle instantly with no token animation", async ({ page }) => {
	const errors = trackErrors(page);

	await openSetup(page);
	await startGameSeam(page, 2, 42);

	await roll(page, 2, 4);
	await expectShipAt(page, 6, 0);

	// The flight never starts: no WAAPI animation on the token, board not animating.
	await expect(page.locator("[data-board]")).toHaveAttribute("data-animating", "false");
	const tokenAnimations = await page.evaluate(
		() => document.querySelector('[data-player="0"]')?.getAnimations().length ?? -1,
	);
	expect(tokenAnimations).toBe(0);

	expect(errors).toEqual([]);
});

test("prefers-reduced-motion: forces Classic HUD and disables the graphics toggle", async ({
	page,
}) => {
	const errors = trackErrors(page);

	await openSetup(page);
	// Even a stored Enhanced preference must not win over the OS preference.
	await page.evaluate((key) => localStorage.setItem(key, "enhanced"), GRAPHICS_KEY);
	await page.reload();
	await expect(page.getByRole("heading", { name: /space monopoly/i })).toBeVisible();

	// The toggle reflects the enforced Classic mode and stands down.
	const toggle = page.locator("[data-action='graphics']").first();
	await expect(toggle).toBeDisabled();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await expect(toggle).toContainText("Classic");

	// No heavy animation anywhere: no canvas layers, no rAF loops — on Setup or board.
	await expect(page.locator("[data-graphics-canvas]")).toHaveCount(0);
	await startGameSeam(page, 2, 42);
	await expect(page.locator("[data-graphics-canvas]")).toHaveCount(0);
	await expect(page.locator("[data-board-fx]")).toHaveCount(0);
	expect(await fxLoopCount(page)).toBe(0);

	expect(errors).toEqual([]);
});
