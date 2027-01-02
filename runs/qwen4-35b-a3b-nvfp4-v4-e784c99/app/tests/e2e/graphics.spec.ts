import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 5 E2E: the Graphics Mode toggle (docs/6-milestone-graphics.md).
 * Headless CI varies WebGL/hardwareConcurrency, so the Enhanced *default*
 * is never asserted — every case drives the explicit toggle and rides the
 * `data-graphics` flip, canvas presence, and the typed `window.__xspace`
 * seam. No blind sleeps: web-first retrying assertions only.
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

function boardMain(page: Page) {
	return page.locator("main[data-graphics]");
}

function graphicsToggle(page: Page) {
	return page.locator('[data-action="toggle-graphics"]');
}

function backdrop(page: Page) {
	return page.locator('[data-backdrop="space"]');
}

async function currentMode(page: Page): Promise<string | null> {
	return boardMain(page).getAttribute("data-graphics");
}

/** Drives the toggle until the board reaches the wanted tier. */
async function ensureMode(page: Page, want: "classic" | "enhanced"): Promise<void> {
	if ((await currentMode(page)) === want) return;
	await graphicsToggle(page).click();
	await expect(boardMain(page)).toHaveAttribute("data-graphics", want);
}

async function seamState(page: Page) {
	return page.evaluate(() => window.__xspace?.getState() ?? null);
}

async function isBusy(page: Page): Promise<boolean> {
	return page.evaluate(() => window.__xspace?.isBusy() ?? false);
}

function claim(page: Page, playerId: number, tile: number): Promise<void> {
	return page.evaluate(
		({ pid, tileIndex }) => {
			window.__xspace?.setOwnership(pid, tileIndex, {
				ownerId: pid,
				outposts: 0,
				starbase: false,
				mortgaged: false,
			});
		},
		{ pid: playerId, tileIndex: tile },
	);
}

test.describe("Space Monopoly — graphics mode (M5)", () => {
	test("toggle flips the tier mid-game without touching game state", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		const before = await seamState(page);
		const original = await currentMode(page);
		expect(original === "classic" || original === "enhanced").toBe(true);

		// Flip once: presentation swaps, the engine never moves.
		await graphicsToggle(page).click();
		const flipped = original === "enhanced" ? "classic" : "enhanced";
		await expect(boardMain(page)).toHaveAttribute("data-graphics", flipped);
		expect(await seamState(page)).toEqual(before);

		// The backdrop canvas exists exactly when Enhanced is live.
		if (flipped === "enhanced") {
			await expect(backdrop(page)).toBeVisible();
			const pointerEvents = await backdrop(page).evaluate(
				(el) => getComputedStyle(el).pointerEvents,
			);
			expect(pointerEvents).toBe("none");
		} else {
			await expect(backdrop(page)).toHaveCount(0);
		}

		// Flip back: the original tier and state survive.
		await graphicsToggle(page).click();
		await expect(boardMain(page)).toHaveAttribute("data-graphics", original ?? "");
		expect(await seamState(page)).toEqual(before);
		expect(errors).toEqual([]);
	});

	test("mid-flight toggle preserves the choreography and the settled turn", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		// Own-sector landing keeps the turn dialog-free; 2+3 steps land on 5.
		await claim(page, 0, 5);
		await page.evaluate(() => window.__xspace?.seedRolls([[2, 3]]));

		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect.poll(isBusy.bind(null, page)).toBe(true);
		// The toggle is deliberately NOT busy-guarded — flip mid-flight.
		const before = await currentMode(page);
		await graphicsToggle(page).click();
		const after = before === "enhanced" ? "classic" : "enhanced";
		await expect(boardMain(page)).toHaveAttribute("data-graphics", after);

		await expect.poll(isBusy.bind(null, page)).toBe(false);
		await expect(page.locator('.ship[data-player="0"]')).toHaveAttribute("data-pos", "5");
		// Own-sector landing opens the Upgrade prompt; DONE settles the turn.
		await page.getByRole("button", { name: /^DONE$/ }).click();
		const state = await seamState(page);
		expect(state?.players[0]?.pos).toBe(5);
		expect(state?.round).toBe(1);

		// The turn still completes normally after the mid-flight swap:
		// END TURN hands off to player 2 (round advances only after all players).
		await page.getByRole("button", { name: /END TURN/i }).click();
		const handedOff = await seamState(page);
		expect(handedOff?.currentPlayerIndex).toBe(1);
		expect(handedOff?.round).toBe(1);
		expect(errors).toEqual([]);
	});

	test("the chosen mode persists across reload and New Game", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await ensureMode(page, "enhanced");
		await expect(backdrop(page)).toBeVisible();

		// Reload parks on Resume (M4); committing restores the persisted mode.
		await page.reload();
		await page.locator('[data-action="resume-game"]').click();
		await expect(boardMain(page)).toHaveAttribute("data-graphics", "enhanced");
		await expect(backdrop(page)).toBeVisible();
		expect((await seamState(page))?.round).toBe(1);

		// A fresh mission keeps the view preference (like the mute pref).
		await graphicsToggle(page).click();
		await expect(boardMain(page)).toHaveAttribute("data-graphics", "classic");
		await page.getByRole("button", { name: "NEW GAME", exact: true }).click();
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(boardMain(page)).toHaveAttribute("data-graphics", "classic");
		expect(errors).toEqual([]);
	});

	test("repeated toggles tear the canvas down cleanly and the game stays live", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		await ensureMode(page, "enhanced");
		await expect(backdrop(page)).toHaveCount(1);

		// Two full classic↔enhanced cycles: never more than one canvas.
		for (let i = 0; i < 2; i += 1) {
			await graphicsToggle(page).click();
			await expect(boardMain(page)).toHaveAttribute("data-graphics", "classic");
			await expect(backdrop(page)).toHaveCount(0);
			await graphicsToggle(page).click();
			await expect(boardMain(page)).toHaveAttribute("data-graphics", "enhanced");
			await expect(backdrop(page)).toHaveCount(1);
		}

		// The app is still fully playable after the teardown cycles.
		await claim(page, 0, 2);
		await page.evaluate(() => window.__xspace?.seedRolls([[1, 1]]));
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect(page.locator('.ship[data-player="0"]')).toHaveAttribute("data-pos", "2");
		await page.getByRole("button", { name: /^DONE$/ }).click();
		await page.getByRole("button", { name: /END TURN/i }).click();
		const handedOff = await seamState(page);
		expect(handedOff?.currentPlayerIndex).toBe(1);
		expect(errors).toEqual([]);
	});

	test("prefers-reduced-motion forces Classic, hides the toggle, and keeps play instant", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await launchMission(page, 2);

		await expect(boardMain(page)).toHaveAttribute("data-graphics", "classic");
		await expect(graphicsToggle(page)).toHaveCount(0);
		await expect(backdrop(page)).toHaveCount(0);

		// Instant 0ms pacing: the flight still settles observably.
		await claim(page, 0, 6);
		await page.evaluate(() => window.__xspace?.seedRolls([[3, 3]]));
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect(page.locator('.ship[data-player="0"]')).toHaveAttribute("data-pos", "6");
		await expect.poll(isBusy.bind(null, page)).toBe(false);
		expect(errors).toEqual([]);
	});

	test("the flight-deck stage tilt exists on desktop Enhanced and flattens on phones", async ({
		page,
	}) => {
		await launchMission(page, 2);
		await ensureMode(page, "enhanced");
		const transform = await page.locator(".stage").evaluate((el) => getComputedStyle(el).transform);
		const viewport = page.viewportSize();
		const desktop = viewport !== null && viewport.width >= 900 && viewport.width > viewport.height;
		if (desktop) {
			expect(transform).not.toBe("none");
		} else {
			expect(transform).toBe("none");
		}
	});
});
