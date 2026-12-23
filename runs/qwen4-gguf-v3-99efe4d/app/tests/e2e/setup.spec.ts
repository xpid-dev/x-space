/**
 * Milestone 3 setup E2E: the expanded Setup screen (names, ship colors,
 * icons, Fast-Pace Modifiers), the Help screen from both entry points, and
 * the hotseat turn-handoff banner.
 */
import { expect, test } from "@playwright/test";
import { collectErrors, endTurn, getState, injectDice, startMatch } from "./support";

test.describe("setup screen", () => {
	test("custom names, colors, and icons carry into the match", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		await expect(page.getByTestId("crew-2")).toBeVisible();

		await page.getByTestId("name-input-0").fill("Zed");
		await page.getByTestId("name-input-1").fill("Ash");
		await page.getByTestId("color-swatch-0-2").click(); // pilot 0 → lime
		await page.getByTestId("icon-0-bot").click();
		await page.getByTestId("crew-2").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		await expect(page.getByTestId("hud-player-0")).toContainText("Zed");
		await expect(page.getByTestId("hud-player-1")).toContainText("Ash");
		// The token carries the chosen hue (lime swatch) as its ship color.
		const style = await page.getByTestId("token-0").getAttribute("style");
		expect(style).toContain("oklch(0.87 0.17 130)");
		expect(errors).toEqual([]);
	});

	test("empty names fall back to the default pilots", async ({ page }) => {
		await page.goto("/");
		await page.getByTestId("name-input-0").fill("   ");
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("hud-player-0")).toContainText("Nova");
	});

	test("ship colors are exclusive between pilots", async ({ page }) => {
		await page.goto("/");
		await page.getByTestId("crew-2").click();
		// Defaults claim colors 0–1; lime (2) is free for pilot 0 to take.
		await page.getByTestId("color-swatch-0-2").click();
		await expect(page.getByTestId("color-swatch-1-2")).toBeDisabled();
		await expect(page.getByTestId("color-swatch-1-0")).toBeEnabled();
		// Releasing the color re-enables it for the other pilot.
		await page.getByTestId("color-swatch-0-0").click();
		await expect(page.getByTestId("color-swatch-1-2")).toBeEnabled();
	});

	test("Quick Start deals two unowned planets per pilot", async ({ page }) => {
		await page.goto("/");
		await page.getByTestId("crew-2").click();
		await page.getByTestId("modifier-quick-start").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		const state = await getState(page);
		expect(Object.keys(state?.owners ?? {})).toHaveLength(4);
		await expect(page.getByTestId("log-entry-0")).toContainText("Quick Start");
	});

	test("modifiers default to off", async ({ page }) => {
		await page.goto("/");
		await expect(page.getByTestId("modifier-quick-start")).toHaveAttribute("aria-checked", "false");
		await expect(page.getByTestId("modifier-turn-limit")).toHaveAttribute("aria-checked", "false");
		await expect(page.getByTestId("modifier-hostile-takeover")).toHaveAttribute(
			"aria-checked",
			"false",
		);
	});
});

test.describe("help screen", () => {
	test("opens from the Setup screen and explains the game", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		await page.getByTestId("help-button").click();
		await expect(page.getByTestId("help-dialog")).toBeVisible();
		await expect(page.getByTestId("help-title")).toContainText("How Space Monopoly works");
		// Copy matches the implemented rules.
		await expect(page.getByTestId("help-body")).toContainText("Escape Thrusters");
		await expect(page.getByTestId("help-body")).toContainText("Hostile Takeover");
		await expect(page.getByTestId("help-body")).toContainText("20 rounds");
		await page.getByTestId("help-close-button").click();
		await expect(page.getByTestId("help-dialog")).toHaveCount(0);
		await expect(page.getByTestId("launch-button")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("opens from the board HUD without disrupting the turn", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);
		await page.getByTestId("hud-help-button").click();
		await expect(page.getByTestId("help-dialog")).toBeVisible();
		await page.getByTestId("help-close-button").click();
		await expect(page.getByTestId("help-dialog")).toHaveCount(0);
		// The turn is untouched: still awaiting the roll.
		await expect(page.getByTestId("roll-button")).toBeVisible();
		expect(errors).toEqual([]);
	});
});

test.describe("turn handoff", () => {
	test("the banner names the active pilot at launch and after every handoff", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page, 2);
		await expect(page.getByTestId("turn-banner")).toContainText("Nova");

		await injectDice(page, 1, 1);
		await page.getByTestId("roll-button").click();
		await endTurn(page);
		await expect(page.getByTestId("turn-banner")).toContainText("Orion");

		await injectDice(page, 2, 2);
		await page.getByTestId("roll-button").click();
		await endTurn(page);
		await expect(page.getByTestId("turn-banner")).toContainText("Nova");
		expect(errors).toEqual([]);
	});
});
