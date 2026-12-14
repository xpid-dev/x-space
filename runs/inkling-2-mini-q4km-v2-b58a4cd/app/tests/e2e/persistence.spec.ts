/**
 * Milestone 4 E2E — auto-save + reload persistence.
 *
 * Coverage: a match persists to localStorage, reload offers Resume or Start
 * New Game, Resume restores the exact settled state, Start New Game discards
 * the save, and corrupt saves are ignored gracefully.
 */
import { expect, test } from "@playwright/test";
import {
	launchNewMatch,
	rollAndSettle,
	seamState,
	setDice,
	setPosition,
	waitForSeam,
} from "./seam-helper";

async function saveContents(
	page: import("@playwright/test").Page,
): Promise<{ version: number; state: Record<string, unknown> } | null> {
	return page.evaluate(() => {
		const raw = window.localStorage.getItem("space-monopoly:save");
		if (!raw) return null;
		try {
			return JSON.parse(raw);
		} catch {
			return null;
		}
	});
}

test.describe("match persistence", () => {
	test("saves the match and offers Resume after reload; Resume restores state", async ({
		page,
	}) => {
		await launchNewMatch(page, 2);

		// Advance one full roll so the save has something to remember.
		await setPosition(page, 0, 2);
		await setDice(page, 1, 2);
		await rollAndSettle(page);
		const before = await seamState(page);
		expect(before.players[0].position).toBe(5);

		const saved = await saveContents(page);
		expect(saved).not.toBeNull();
		if (!saved) throw new Error("expected a saved match");
		expect(saved.version).toBe(1);
		expect((saved.state as { turnNumber: number }).turnNumber).toBe(before.turnNumber);

		// Reload — the resume dialog must appear above the setup screen.
		await page.reload();
		await expect(page.getByTestId("resume-dialog")).toBeVisible();

		const resumedDialog = page.getByTestId("resume-dialog");
		await expect(resumedDialog).toContainText("Turn");

		// Resume re-mounts the board with the exact settled state.
		await page.getByTestId("resume-game-button").click();
		await waitForSeam(page);
		const after = await seamState(page);
		expect(after.players[0].position).toBe(5);
		expect(after.turnNumber).toBe(before.turnNumber);
		expect(after.roundNumber).toBe(before.roundNumber);
		expect(after.players[0].position).toBe(before.players[0].position);
	});

	test("Start New Game discards the saved match and lands on setup", async ({ page }) => {
		await launchNewMatch(page, 2);
		await setPosition(page, 0, 2);
		await setDice(page, 1, 2);
		await rollAndSettle(page);

		await page.reload();
		await expect(page.getByTestId("resume-dialog")).toBeVisible();

		await page.getByTestId("start-new-game-button").click();

		// Setup screen is back with no seam (fresh context mounts the splash).
		await page.waitForSelector("main", { state: "visible" });
		await expect(page.getByRole("radio", { name: /2 Ships/ })).toBeVisible();

		const saved = await saveContents(page);
		expect(saved).toBeNull();
	});

	test("ignores a corrupt save and stays on the setup screen", async ({ page }) => {
		await page.goto("/?test=1");

		// Seed a broken save before the app reads it (the app reads on mount).
		await page.evaluate(() => {
			window.localStorage.setItem(
				"space-monopoly:save",
				'{"version": 99, "state": {"players": []}',
			);
		});

		await page.reload();

		// No resume dialog, app healthy, save cleared.
		await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
		await page.waitForSelector("main", { state: "visible" });

		const saved = await saveContents(page);
		expect(saved).toBeNull();
	});

	test("ignores a structurally invalid save", async ({ page }) => {
		await page.goto("/?test=1");

		await page.evaluate(() => {
			window.localStorage.setItem(
				"space-monopoly:save",
				JSON.stringify({
					version: 1,
					savedAt: new Date().toISOString(),
					state: {
						version: 1,
						playerCount: 2,
						players: [], // required: exactly playerCount players
						properties: {},
						log: [],
						turnNumber: 1,
						roundNumber: 1,
						currentPlayerIndex: 0,
						lastRoll: null,
						rolledThisTurn: false,
						pendingPurchase: null,
						pendingUpgrade: null,
						pendingLiquidation: null,
						pendingCard: null,
						pendingTakeover: null,
						victory: null,
						options: { quickStart: false, turnLimit: false, hostileTakeover: false },
						decks: { cosmicAnomaly: [], subspaceTransmission: [] },
						lastAction: null,
						awaitingEscape: null,
					},
				}),
			);
		});

		await page.reload();

		await expect(page.getByTestId("resume-dialog")).toHaveCount(0);
		await page.waitForSelector("main", { state: "visible" });
	});
});
