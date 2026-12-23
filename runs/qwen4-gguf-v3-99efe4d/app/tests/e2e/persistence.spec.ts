/**
 * Persistence E2E (M4): autosave after every transition, the Resume/New Game
 * prompt on reload, exact mid-turn restoration (including open dialogs), and
 * silent decay of corrupt or incompatible saves. Runs at both viewports.
 */
import { expect, test } from "@playwright/test";
import { LEGACY_SAVE_KEY_V1, LEGACY_SAVE_KEY_V2, SAVE_KEY } from "../../src/lib/stores/save-keys";
import { collectErrors, getState, roll, startMatch, waitForAutosave } from "./support";

test("reload mid-dialog restores the exact game state", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page);
	// 1+2 = 3 pips → Andromeda (unowned galaxy) → the Buy dialog owns the turn.
	await roll(page, 0, 1, 2, "3");
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	const before = await getState(page);

	await waitForAutosave(page);
	await page.reload();

	// The Setup screen offers the choice — nothing auto-restores.
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("resume-title")).toContainText("Nova");
	await expect(page.getByTestId("board")).toHaveCount(0);

	await page.getByTestId("resume-button").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Exact restoration: credits, positions, owners, dice, log — everything.
	const after = await getState(page);
	expect(after).toEqual(before);
	// And the dialog that was open before the reload is still open.
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	expect(errors).toEqual([]);
});

test("a corrupt, empty, or incompatible save is discarded silently", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page);
	await waitForAutosave(page);

	const corruptions = [
		"{not json at all",
		"",
		JSON.stringify({ v: 999, savedAt: 1, game: {} }), // future schema version
		JSON.stringify({ v: 2, savedAt: 1, game: { players: [], currentPlayerIndex: 0 } }),
		JSON.stringify({ v: 2, savedAt: 1, game: { players: [{ id: 0 }], currentPlayerIndex: 9 } }),
		// v2 seats must enum-check: an unknown controller decays like any corruption.
		JSON.stringify({
			v: 2,
			savedAt: 1,
			game: {
				players: [
					{
						id: 0,
						name: "a",
						credits: 1,
						position: 0,
						inBlackHole: false,
						blackHoleTurns: 0,
						isEliminated: false,
						color: "",
						icon: "",
						heldCards: [],
						controller: "robot",
						aiProfile: "conservative",
					},
					{
						id: 1,
						name: "b",
						credits: 1,
						position: 0,
						inBlackHole: false,
						blackHoleTurns: 0,
						isEliminated: false,
						color: "",
						icon: "",
						heldCards: [],
						controller: "human",
						aiProfile: "conservative",
					},
				],
				currentPlayerIndex: 0,
			},
		}),
	];
	for (const corrupt of corruptions) {
		// M7: write to the CURRENT v3 key (it outranks any legacy copy at boot),
		// so the corrupt/incompatible payload is what the app actually loads.
		await page.evaluate(({ value, key }) => localStorage.setItem(key, value), {
			value: corrupt,
			key: SAVE_KEY,
		});
		await page.reload();
		await expect(page.getByTestId("launch-button")).toBeVisible();
		await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
		await expect(page.getByTestId("board")).toHaveCount(0);
	}
	// A corrupt LEGACY save decays through the migration path just the same.
	await page.evaluate(({ value, key }) => localStorage.setItem(key, value), {
		value: "{not json",
		key: LEGACY_SAVE_KEY_V1,
	});
	await page.reload();
	await expect(page.getByTestId("launch-button")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("starting a new game overwrites the old save", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page, 2);
	// 3+3 = 6 pips → Phobos (unowned) → Buy dialog.
	await roll(page, 0, 3, 3, "6");
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await waitForAutosave(page);

	await page.reload();
	await page.getByTestId("resume-new-game").click();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);

	// A fresh 4-pilot match replaces the saved one.
	await page.getByTestId("crew-4").click();
	await page.getByTestId("launch-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	const fresh = await getState(page);
	expect(fresh?.players).toHaveLength(4);
	expect(fresh?.turnCount).toBe(0);

	await waitForAutosave(page);
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("resume-title")).toContainText("Lyra");
	expect(errors).toEqual([]);
});

test("discarding the save persists across reloads", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page);
	await waitForAutosave(page);
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();

	// "Start New Game" discards the keys immediately — and the discard sticks
	// (M7: the v3 key AND both legacy keys are removed).
	await page.getByTestId("resume-new-game").click();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	const stored = await page.evaluate(
		({ current, v2, v1 }) => ({
			v3: localStorage.getItem(current),
			v2: localStorage.getItem(v2),
			v1: localStorage.getItem(v1),
		}),
		{ current: SAVE_KEY, v2: LEGACY_SAVE_KEY_V2, v1: LEGACY_SAVE_KEY_V1 },
	);
	expect(stored.v3).toBeNull();
	expect(stored.v2).toBeNull();
	expect(stored.v1).toBeNull();

	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	await expect(page.getByTestId("launch-button")).toBeVisible();
	expect(errors).toEqual([]);
});
