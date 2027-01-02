import { expect, type Page, test } from "@playwright/test";
import v1Fixture from "../../src/lib/engine/fixtures/v1-save.json" with { type: "json" };
import v2Fixture from "../../src/lib/engine/fixtures/v2-save.json" with { type: "json" };

const SAVE_KEY = "space-monopoly.save";

async function launch(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.waitForFunction(() => Boolean(window.__spaceMonopolyE2E));
	await page.evaluate(() => window.__spaceMonopolyE2E?.queueDice([[1, 1]]));
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

test("launch saves a versioned snapshot and Resume restores it without rewriting", async ({
	page,
}) => {
	await launch(page);
	const saved = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	expect(saved).not.toBeNull();
	expect(JSON.parse(saved ?? "{}").schemaVersion).toBe(3);
	await page.reload();
	await expect(page.getByRole("button", { name: "RESUME GAME", exact: true })).toBeVisible();
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBe(saved);
});

for (const fixture of [v1Fixture, v2Fixture]) {
	test(`concrete v${fixture.schemaVersion} fixture migrates losslessly through localStorage`, async ({
		page,
	}) => {
		await page.addInitScript(
			({ key, envelope }) => localStorage.setItem(key, JSON.stringify(envelope)),
			{ key: SAVE_KEY, envelope: fixture },
		);
		await page.goto("/?e2e=1");
		await expect(page.getByRole("status")).toContainText("migrated to save v3");
		const rewritten = await page.evaluate(
			(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
			SAVE_KEY,
		);
		expect(rewritten.schemaVersion).toBe(3);
		expect(rewritten.state.round).toBe(7);
		expect(rewritten.state.modifiers.turnLimit).toBe(true);
		if (fixture.schemaVersion === 1) {
			expect(rewritten.state.players[0].controller).toEqual({ type: "human" });
			expect(rewritten.state.players[1].controller).toEqual({ type: "human" });
			expect(rewritten.state.players[2].controller).toEqual({ type: "human" });
		} else {
			expect(rewritten.state.players[0].controller).toEqual({ type: "ai", profile: "aggressive" });
			expect(rewritten.state.players[2].controller).toEqual({ type: "human" });
		}
		await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
		await expect(page.locator("[data-game-screen]")).toBeVisible();
	});
}

test("Start New Game clears the saved mission and returns to Setup", async ({ page }) => {
	await launch(page);
	await page.reload();
	await page.getByRole("button", { name: "START NEW GAME", exact: true }).click();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
});

test("failed migration recovery warns through later active-game transitions", async ({ page }) => {
	await page.addInitScript(
		({ key, envelope }) => {
			localStorage.setItem(key, JSON.stringify(envelope));
			const original = Storage.prototype.setItem;
			Storage.prototype.setItem = function (candidate, value) {
				if (candidate === key) throw new DOMException("quota exceeded", "QuotaExceededError");
				return original.call(this, candidate, value);
			};
		},
		{ key: SAVE_KEY, envelope: v1Fixture },
	);
	await page.goto("/?e2e=1");
	await expect(page.locator(".save-notice[role='status']")).toContainText("rewrite unavailable");
	await page.getByRole("button", { name: "RESUME GAME", exact: true }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	await expect(page.getByRole("alert")).toContainText("Mission progress could not be saved");
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.getByRole("alert")).toContainText("Mission progress could not be saved");
});

test("active-game save failures remain visible after a later transition", async ({ page }) => {
	await launch(page);
	await page.evaluate((key) => {
		const original = Storage.prototype.setItem;
		Storage.prototype.setItem = function (candidate, value) {
			if (candidate === key) throw new DOMException("quota exceeded", "QuotaExceededError");
			return original.call(this, candidate, value);
		};
	}, SAVE_KEY);
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.getByRole("alert")).toContainText("Mission progress could not be saved");
});

test("failed New Mission removal warns and prevents the old save from returning", async ({
	page,
}) => {
	await launch(page);
	await page.evaluate((key) => {
		const original = Storage.prototype.removeItem;
		Storage.prototype.removeItem = function (candidate) {
			if (candidate === key) throw new DOMException("remove failed", "SecurityError");
			return original.call(this, candidate);
		};
	}, SAVE_KEY);
	await page
		.locator("[data-command-deck]")
		.getByRole("button", { name: "NEW MISSION", exact: true })
		.click();
	await expect(page.getByRole("alert")).toContainText("could not be cleared");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION", exact: true })).toBeVisible();
	await page.reload();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION", exact: true })).toBeVisible();
	await expect(page.getByRole("button", { name: "RESUME GAME", exact: true })).toHaveCount(0);
});

test("total clear failure cancels New Mission and preserves the active game", async ({ page }) => {
	await launch(page);
	await page.evaluate((key) => {
		const originalRemove = Storage.prototype.removeItem;
		const originalSet = Storage.prototype.setItem;
		Storage.prototype.removeItem = function (candidate) {
			if (candidate === key) throw new DOMException("remove failed", "SecurityError");
			return originalRemove.call(this, candidate);
		};
		Storage.prototype.setItem = function (candidate, value) {
			if (candidate === key) throw new DOMException("write failed", "QuotaExceededError");
			return originalSet.call(this, candidate, value);
		};
	}, SAVE_KEY);
	await page
		.locator("[data-command-deck]")
		.getByRole("button", { name: "NEW MISSION", exact: true })
		.click();
	await expect(page.getByRole("alert")).toContainText("current mission preserved");
	await expect(page.locator("[data-game-screen]")).toBeVisible();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION", exact: true })).toHaveCount(0);
});

test("corrupt saves are quarantined without blocking a new mission", async ({ page }) => {
	await page.goto("/?e2e=1");
	await page.evaluate((key) => localStorage.setItem(key, "{broken"), SAVE_KEY);
	await page.reload();
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await expect(page.getByRole("button", { name: "RESUME GAME", exact: true })).toHaveCount(0);
	await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
});
