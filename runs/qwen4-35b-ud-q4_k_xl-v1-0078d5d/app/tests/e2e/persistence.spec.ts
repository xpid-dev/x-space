import { expect, type Page, test } from "@playwright/test";

const SAVE_KEY = "space-monopoly:save";

interface TrackedErrors {
	errors: string[];
}

function trackErrors(page: Page): TrackedErrors {
	const tracked: TrackedErrors = { errors: [] };
	page.on("pageerror", (err) => tracked.errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") tracked.errors.push(msg.text());
	});
	return tracked;
}

async function loadGame(page: Page): Promise<TrackedErrors> {
	const tracked = trackErrors(page);
	await page.goto("/");
	await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);
	await expect(page.getByTestId("game-board")).toBeVisible();
	return tracked;
}

function fullState(page: Page): Promise<string> {
	return page.evaluate(() => JSON.stringify(window.__SPACE_MONOPOLY__.getState()));
}

/** Play one resolved turn so an auto-save definitely exists. */
async function playOneTurn(page: Page) {
	await page.evaluate(() => {
		window.__SPACE_MONOPOLY__.teleport(0, 5);
		window.__SPACE_MONOPOLY__.setDiceQueue([2, 3]);
	});
	await page.getByTestId("roll-button").click();
	// Landing on unclaimed Whirlpool opens the purchase prompt — decline it.
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("pass-button").click();
}

test.describe("auto-save & resume persistence", () => {
	test("writes a versioned save to localStorage after every transition", async ({ page }) => {
		const { errors } = await loadGame(page);
		await playOneTurn(page);

		const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
		expect(raw).not.toBeNull();
		const envelope = JSON.parse(raw ?? "{}") as { schema: number; state: { turnNumber: number } };
		expect(envelope.schema).toBe(1);
		expect(envelope.state.turnNumber).toBe(1);
		expect(errors).toEqual([]);
	});

	test("refreshing mid-turn restores the exact game state via Resume Game", async ({ page }) => {
		const { errors } = await loadGame(page);
		await playOneTurn(page);
		const before = await fullState(page);

		await page.reload();
		await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);

		// The resume prompt offers both choices.
		await expect(page.getByTestId("resume-dialog")).toBeVisible();
		await expect(page.getByTestId("resume-load-button")).toBeVisible();
		await expect(page.getByTestId("resume-new-game-button")).toBeVisible();

		await page.getByTestId("resume-load-button").click();
		await expect(page.getByTestId("resume-dialog")).toBeHidden();

		// Exact state restoration — every field matches the pre-refresh snapshot.
		const after = await fullState(page);
		expect(JSON.parse(after)).toEqual(JSON.parse(before));

		// The restored turn is still playable (phase "end" → End Turn works).
		await expect(page.getByTestId("end-turn-button")).toBeVisible();
		await page.getByTestId("end-turn-button").click();
		const state = await page.evaluate(() => window.__SPACE_MONOPOLY__.getState());
		expect(state.currentPlayerIndex).toBe(1);
		expect(errors).toEqual([]);
	});

	test("Start New Game from the prompt discards the save and starts fresh", async ({ page }) => {
		const { errors } = await loadGame(page);
		await playOneTurn(page);

		await page.reload();
		await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);
		await expect(page.getByTestId("resume-dialog")).toBeVisible();
		await page.getByTestId("resume-new-game-button").click();
		await expect(page.getByTestId("resume-dialog")).toBeHidden();

		const save = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
		expect(save).toBeNull();
		const state = await page.evaluate(() => window.__SPACE_MONOPOLY__.getState());
		expect(state.turnNumber).toBe(1);
		expect(state.players.every((p) => p.credits === 1500 && p.position === 0)).toBe(true);
		expect(errors).toEqual([]);
	});

	test("gracefully discards corrupt and incompatible saves without crashing", async ({ page }) => {
		const { errors } = await loadGame(page);
		await playOneTurn(page);

		for (const payload of ["{corrupt!!!", JSON.stringify({ schema: 99, state: {} }), "null"]) {
			await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), {
				key: SAVE_KEY,
				value: payload,
			});
			await page.reload();
			await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);

			// No resume prompt, and the game is fully playable.
			await expect(page.getByTestId("resume-dialog")).toBeHidden();
			await expect(page.getByTestId("roll-button")).toBeVisible();
			await page.evaluate(() => window.__SPACE_MONOPOLY__.setDiceQueue([1, 1]));
			await page.getByTestId("roll-button").click();
			await expect(page.getByTestId("hud")).toHaveAttribute("data-phase", "end");
		}
		expect(errors).toEqual([]);
	});

	test("does not offer resume when no save exists", async ({ page }) => {
		const { errors } = await loadGame(page);
		await expect(page.getByTestId("resume-dialog")).toBeHidden();
		expect(errors).toEqual([]);
	});
});
