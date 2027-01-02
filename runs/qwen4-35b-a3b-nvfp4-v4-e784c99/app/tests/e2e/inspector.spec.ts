import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 4 E2E: the Sector Tactical Dossier inspector
 * (docs/5-milestone-polish.md §3, docs/DESIGN-BRIEF.md §6.4) — any board
 * tile opens a read-only sheet with the full rent ladder, values, and owner
 * without ever disturbing the active turn; Escape/toggle/close all work.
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

async function seamState(page: Page) {
	return page.evaluate(() => window.__xspace?.getState() ?? null);
}

test.describe("Space Monopoly — Sector Tactical Dossier (M4)", () => {
	test("a property tile opens the full dossier without disturbing the turn", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		const before = await seamState(page);

		await page.locator('button[data-tile="5"]').click();
		const dossier = page.locator('[data-dossier="open"]');
		await expect(dossier).toBeVisible();
		await expect(dossier).toHaveAttribute("data-dossier-tile", "5");
		await expect(dossier).toContainText("MARS");

		// Full rent ladder: base → pair → 3 outposts → starbase.
		await expect(dossier.locator("[data-rent-tier]")).toHaveCount(6);
		await expect(dossier.locator('[data-rent-tier="base"]')).toContainText("20 CR");
		await expect(dossier.locator('[data-rent-tier="starbase"]')).toContainText("160 CR");
		await expect(dossier).toContainText("UNCLAIMED SECTOR");
		await expect(dossier.locator("[data-dossier-price]")).toHaveAttribute(
			"data-dossier-price",
			"100",
		);

		// Read-only: the settled match is untouched.
		const after = await seamState(page);
		expect(after?.phase).toBe("rolling");
		expect(after?.currentPlayerIndex).toBe(before?.currentPlayerIndex);
		expect(after?.players).toEqual(before?.players);
		expect(after?.ownership).toEqual(before?.ownership);

		await page.keyboard.press("Escape");
		await expect(dossier).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("the same tile toggles the dossier; a different tile switches it", async ({ page }) => {
		await launchMission(page, 2);
		// Top-row tiles stay visible above the phone bottom-sheet dossier.
		await page.locator('button[data-tile="16"]').click();
		await expect(page.locator('[data-dossier="open"]')).toBeVisible();

		await page.locator('button[data-tile="16"]').click();
		await expect(page.locator('[data-dossier="open"]')).toHaveCount(0);

		await page.locator('button[data-tile="16"]').click();
		await page.locator('button[data-tile="17"]').click();
		await expect(page.locator('[data-dossier="open"]')).toHaveAttribute("data-dossier-tile", "17");
	});

	test("special tiles show rule copy instead of a rent ladder", async ({ page }) => {
		await launchMission(page, 2);
		await page.locator('button[data-tile="14"]').click();
		const dossier = page.locator('[data-dossier="open"]');
		await expect(dossier).toContainText("BLACK HOLE");
		await expect(dossier.locator(".dossier-copy li")).toHaveCount(2);
		await expect(dossier.locator("[data-rent-tier]")).toHaveCount(0);
	});

	test("an owned sector shows the owner livery, live rent, and the active tier", async ({
		page,
	}) => {
		await launchMission(page, 2);
		await page.evaluate(() => {
			window.__xspace?.setOwnership(0, 5, {
				ownerId: 0,
				outposts: 0,
				starbase: false,
				mortgaged: false,
			});
		});
		await page.locator('button[data-tile="5"]').click();
		const dossier = page.locator('[data-dossier="open"]');
		await expect(dossier).toContainText("VANGUARD-1");
		await expect(dossier).toContainText("LIVE RENT · 20 CR");
		await expect(dossier.locator('[data-rent="20"]')).toBeVisible();
		await expect(dossier.locator(".rent-active")).toHaveAttribute("data-rent-tier", "base");
	});

	test("the dossier stays shut while a decision dialog owns the turn", async ({ page }) => {
		await launchMission(page, 2);
		await page.evaluate(() => {
			window.__xspace?.seedRolls([[1, 2]]);
		});
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible();

		// Force past the modal overlay: the phase guard still refuses the sheet.
		await page.locator('[data-tile="5"]').click({ force: true });
		await expect(page.locator('[data-dossier="open"]')).toHaveCount(0);
	});
});
