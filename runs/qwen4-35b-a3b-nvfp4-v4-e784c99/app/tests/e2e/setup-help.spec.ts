import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 3 E2E: the extended Setup screen (callsigns, liveries, hulls,
 * Fast-Pace Modifiers), the Flight Manual from both entry points, and the
 * Quick Start deal — all through the typed `window.__xspace` seam.
 */

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchMission(page: Page, crew: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	if (crew !== 2) {
		await page.getByRole("button", { name: `${crew} PLAYERS` }).click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
}

test.describe("Space Monopoly — setup & flight manual (M3)", () => {
	test("callsign, livery, hull, and Turn Limit flow through to the board", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await page.getByRole("button", { name: "3 PLAYERS" }).click();
		await expect(page.locator(".seat-card")).toHaveCount(3);

		await page.getByLabel("Player 1 callsign").fill("NOVA-7");
		const firstSeat = page.locator(".seat-card").first();
		await firstSeat.getByRole("button", { name: "CRIMSON WATCH" }).click();
		await firstSeat.getByRole("button", { name: "AEGIS hull" }).click();
		await page.getByRole("button", { name: /TURN LIMIT/i }).click();
		await expect(page.getByRole("button", { name: /TURN LIMIT/i })).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const state = await page.evaluate(() => window.__xspace?.getState());
		expect(state?.players).toHaveLength(3);
		expect(state?.players[0]?.name).toBe("NOVA-7");
		expect(state?.players[0]?.livery).toBe("#ff5c77");
		expect(state?.players[0]?.hull).toBe("aegis");
		expect(state?.modifiers.turnLimit).toBe(true);
		expect(state?.modifiers.quickStart).toBe(false);
		// Round counter shows the limit while the modifier is armed.
		await expect(page.locator(".deck-round")).toContainText("ROUND 1/20");
		await expect(page.locator('[data-standing="0"]')).toContainText("NOVA-7");
		expect(errors).toEqual([]);
	});

	test("Flight Manual opens from Setup and returns to the briefing", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await page.getByRole("button", { name: /FLIGHT MANUAL/i }).click();

		await expect(page.getByRole("heading", { name: "FLIGHT MANUAL" })).toBeVisible();
		await expect(page.getByText("MISSION OBJECTIVE")).toBeVisible();
		await expect(page.getByText("BLACK HOLE 14")).toBeVisible();

		await page.getByRole("button", { name: /BACK TO BRIEFING/i }).click();
		await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Flight Manual opens from the board HUD and returns", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await page.getByRole("button", { name: /^HELP$/ }).click();

		await expect(page.getByRole("heading", { name: "FLIGHT MANUAL" })).toBeVisible();
		await expect(page.getByText("TURN STRUCTURE")).toBeVisible();

		await page.getByRole("button", { name: /BACK TO BOARD/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Quick Start deals two sectors per commander at launch", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await page.getByRole("button", { name: /QUICK START/i }).click();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const owned = await page.evaluate(() => {
			const state = window.__xspace?.getState();
			if (!state) return -1;
			return Object.values(state.ownership).length;
		});
		expect(owned).toBe(4);
		expect(errors).toEqual([]);
	});

	test("modifiers all default off on a fresh briefing", async ({ page }) => {
		await page.goto("/");
		for (const name of [/QUICK START/i, /TURN LIMIT/i, /HOSTILE TAKEOVER/i]) {
			await expect(page.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
		}
	});
});
