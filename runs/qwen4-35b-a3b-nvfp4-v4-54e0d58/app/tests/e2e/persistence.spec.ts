import { expect, type Page, test } from "@playwright/test";
import { boot, queueDice, seamState, startMatch, takeTurn, trackErrors } from "./helpers";

const SAVE_KEY = "xspace-save";
const PREFS_KEY = "xspace-prefs";

/**
 * Milestone 4 persistence E2E: the auto-save envelope restores an exact match
 * state after a reload (resume chooser), corrupt/incompatible/finished saves
 * are dropped silently, and the mute preference persists independently.
 * Runs at desktop AND mobile.
 */

/** Surgery on the stored envelope: top-level fields and/or nested state fields. */
async function patchSave(
	page: Page,
	envelopePatch: Record<string, unknown>,
	statePatch: Record<string, unknown> = {},
): Promise<void> {
	await page.evaluate(
		({ key, e, s }) => {
			const raw = localStorage.getItem(key);
			if (!raw) return;
			const envelope = JSON.parse(raw) as Record<string, unknown>;
			Object.assign(envelope, e);
			if (typeof envelope.state === "object" && envelope.state !== null) {
				Object.assign(envelope.state as Record<string, unknown>, s);
			}
			localStorage.setItem(key, JSON.stringify(envelope));
		},
		{ key: SAVE_KEY, e: envelopePatch, s: statePatch },
	);
}

test.describe("persistence & resume", () => {
	test("a live match survives a reload: the resume chooser restores exact state", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		// Play two real turns so persist() has written the envelope.
		await queueDice(page, [[1, 2]]); // Nova 0 → 3 (galaxy: buy prompt → Pass)
		await takeTurn(page);
		await queueDice(page, [[2, 2]]); // Orion 0 → 4
		await takeTurn(page);
		const before = await seamState(page);
		expect(before).not.toBeNull();

		await page.reload();
		const offer = page.locator("[data-testid='resume-offer']");
		await expect(offer).toBeVisible();
		await offer.getByRole("button", { name: "Resume Game" }).click();
		await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();

		const after = await seamState(page);
		expect(after?.players).toEqual(before?.players);
		expect(after?.ownership).toEqual(before?.ownership);
		expect(after?.round).toBe(before?.round);
		expect(after?.currentPlayerIndex).toBe(before?.currentPlayerIndex);
		expect(after?.winnerId).toBeNull();
		expect(errors).toEqual([]);
	});

	test("a corrupt save is dropped: setup loads clean with no resume offer", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]);
		await takeTurn(page); // a valid save now exists
		await page.evaluate((key) => localStorage.setItem(key, "{not json!!"), SAVE_KEY);

		await page.reload();
		await expect(page.getByRole("button", { name: "Start Match" })).toBeVisible();
		await expect(page.locator("[data-testid='resume-offer']")).toHaveCount(0);
		// The corrupt key is removed so the next save writes fresh.
		const raw = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
		expect(raw).toBeNull();
		expect(errors).toEqual([]);
	});

	test("a save from another schema version is ignored", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]);
		await takeTurn(page);
		await patchSave(page, { schema: 999 });

		await page.reload();
		await expect(page.locator("[data-testid='resume-offer']")).toHaveCount(0);
		await expect(page.getByRole("button", { name: "Start Match" })).toBeVisible();
	});

	test("a finished match never resumes: winner-bearing saves are terminal", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]);
		await takeTurn(page);
		await patchSave(page, {}, { winnerId: "p1" });

		await page.reload();
		await expect(page.locator("[data-testid='resume-offer']")).toHaveCount(0);
		await expect(page.getByRole("button", { name: "Start Match" })).toBeVisible();
	});

	test("the mute preference survives a reload, independent of the save", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]);
		await takeTurn(page);

		const toggle = page.locator("[data-testid='mute-toggle']");
		await expect(toggle).toHaveAttribute("aria-pressed", "false");
		await toggle.click();
		await expect(toggle).toHaveAttribute("aria-pressed", "true");

		await page.reload();
		await page.locator("[data-testid='resume-game']").click();
		await expect(page.locator("[data-testid='mute-toggle']")).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		const prefs = await page.evaluate((key) => localStorage.getItem(key), PREFS_KEY);
		expect(prefs).toContain("true");
	});

	test("the graphics preference survives reloads and never clobbers mute", async ({ page }) => {
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]);
		await takeTurn(page);

		const mute = page.locator("[data-testid='mute-toggle']");
		const graphics = page.locator("[data-testid='graphics-toggle']");
		// The headless capability default is machine-dependent: assert against
		// the observed starting state, not a hardcoded one.
		const pressed = await graphics.getAttribute("aria-pressed");
		expect(pressed === "true" || pressed === "false").toBe(true);
		const initialGraphics = pressed === "true" ? "true" : "false";
		const flipped = initialGraphics === "true" ? "false" : "true";

		// Mute first, then graphics: the shared prefs record must keep both.
		await mute.click();
		await graphics.click();
		await expect(mute).toHaveAttribute("aria-pressed", "true");
		await expect(graphics).toHaveAttribute("aria-pressed", flipped);

		await page.reload();
		await page.locator("[data-testid='resume-game']").click();
		await expect(mute).toHaveAttribute("aria-pressed", "true");
		await expect(graphics).toHaveAttribute("aria-pressed", flipped);

		// Changing graphics alone must preserve mute (read-modify-write).
		await graphics.click();
		await page.reload();
		await page.locator("[data-testid='resume-game']").click();
		await expect(mute).toHaveAttribute("aria-pressed", "true");
		await expect(graphics).toHaveAttribute("aria-pressed", initialGraphics);

		const raw = await page.evaluate((key) => localStorage.getItem(key), PREFS_KEY);
		const parsed = JSON.parse(raw ?? "{}") as { muted?: boolean; graphics?: string };
		expect(parsed.muted).toBe(true);
		expect(parsed.graphics === "classic" || parsed.graphics === "enhanced").toBe(true);
	});
});
