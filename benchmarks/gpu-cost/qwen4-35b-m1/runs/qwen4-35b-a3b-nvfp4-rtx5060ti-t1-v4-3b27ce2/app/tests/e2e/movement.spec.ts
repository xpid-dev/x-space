import { expect, type Page, test } from "@playwright/test";

/**
 * Movement & twist choreography, driven through the test seam
 * (?xspace-seam=1). The engine is deterministic under injected dice, so the
 * spec asserts settled positions rather than racing the animation.
 *
 * `window.__xspace` is typed globally by src/lib/stores/game.svelte.ts.
 */

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchTwoPlayerGame(page: Page): Promise<string[]> {
	const errors = trackErrors(page);
	await page.goto("/?xspace-seam=1");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();

	await page.getByRole("button", { name: /2\s*PLAYERS/i }).click();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();

	await expect(page.locator("[data-tile]")).toHaveCount(28);
	await expect(page.locator("[data-player]")).toHaveCount(2);
	return errors;
}

async function rollAndWait(page: Page, dieOne: number, dieTwo: number): Promise<void> {
	await page.evaluate(([a, b]) => window.__xspace?.setDice(a, b), [dieOne, dieTwo] as const);
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	await expect
		.poll(() => page.evaluate(() => window.__xspace?.isBusy() ?? true), {
			timeout: 8_000,
		})
		.toBe(false);
}

async function placeAndWait(page: Page, playerIndex: number, pos: number): Promise<void> {
	await page.evaluate(([i, p]) => window.__xspace?.place(i, p), [playerIndex, pos] as const);
}

/** Mirrors FACE_ANGLES in src/lib/components/hud/choreography.ts. */
const FACE_ROTATION_X: Record<number, number> = {
	1: 0,
	2: -90,
	3: 0,
	4: 0,
	5: 90,
	6: 0,
};
const FACE_ROTATION_Y: Record<number, number> = {
	1: 0,
	2: 0,
	3: -90,
	4: 90,
	5: 0,
	6: 180,
};

test("setup launches a two-player game with a 28-tile ring", async ({ page }) => {
	const errors = await launchTwoPlayerGame(page);
	expect(errors).toEqual([]);
});

test("dice movement advances the active ship tile by tile", async ({ page }) => {
	const errors = await launchTwoPlayerGame(page);

	await rollAndWait(page, 3, 2); // sum 5 from sector 0
	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(0))).toBe(5);

	// Pass the turn, then player 2 rolls a double one.
	await page.getByRole("button", { name: /END TURN/i }).click();
	await rollAndWait(page, 1, 1);
	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(1))).toBe(2);

	expect(errors).toEqual([]);
});

test("wraps past Earth at the 27→0 boundary and banks the +200 grant", async ({ page }) => {
	const errors = await launchTwoPlayerGame(page);

	// Sector 26 + (1,3) → 27 → 0 (Earth pass) → 1 → 2: one wrap, one grant.
	await placeAndWait(page, 0, 26);
	await rollAndWait(page, 1, 3);
	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(0))).toBe(2);
	await expect.poll(() => page.evaluate(() => window.__xspace?.creditsOf(0))).toBe(1700);

	expect(errors).toEqual([]);
});

test("wormhole 7→21 warps without an Earth grant; 21→7 pays the flyby", async ({ page }) => {
	const errors = await launchTwoPlayerGame(page);

	// Sector 5 + (1,1) → sector 7 → wormhole to 21. No Earth crossed: no grant.
	await placeAndWait(page, 0, 5);
	await rollAndWait(page, 1, 1);
	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(0))).toBe(21);
	await expect.poll(() => page.evaluate(() => window.__xspace?.creditsOf(0))).toBe(1500);

	await page.getByRole("button", { name: /END TURN/i }).click();

	// Sector 19 + (1,1) → 21 → wormhole back to 7: crosses Earth (27→0) → +200.
	await placeAndWait(page, 1, 19);
	await rollAndWait(page, 1, 1);
	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(1))).toBe(7);
	await expect.poll(() => page.evaluate(() => window.__xspace?.creditsOf(1))).toBe(1700);

	expect(errors).toEqual([]);
});

test("black hole captures, then a non-double burns fuel to escape", async ({ page }) => {
	const errors = await launchTwoPlayerGame(page);

	// Sector 12 + (1,1) → 14 → captured (capture turn keeps blackHoleTurns at 0).
	await placeAndWait(page, 0, 12);
	await rollAndWait(page, 1, 1);
	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(0))).toBe(14);
	await expect.poll(() => page.evaluate(() => window.__xspace?.blackHoleTurnsOf(0))).toBe(0);

	await page.getByRole("button", { name: /END TURN/i }).click();
	// Player 2 passes quickly.
	await rollAndWait(page, 2, 3);
	await page.getByRole("button", { name: /END TURN/i }).click();

	// Trapped commander rolls a non-double with credits: burns 50 CR thruster
	// fuel, escapes, and holds position on sector 14.
	await rollAndWait(page, 1, 2);
	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(0))).toBe(14);
	await expect.poll(() => page.evaluate(() => window.__xspace?.creditsOf(0))).toBe(1450);

	expect(errors).toEqual([]);
});

test("reduced motion collapses the turn choreography and still settles the dice faces", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
	const errors = await launchTwoPlayerGame(page);

	const started = Date.now();
	// (2,5) from sector 0 lands on Wormhole Alpha (7) → warp to 21, no grant.
	await rollAndWait(page, 2, 5);
	const elapsed = Date.now() - started;

	await expect.poll(() => page.evaluate(() => window.__xspace?.posOf(0))).toBe(21);
	await expect.poll(() => page.evaluate(() => window.__xspace?.creditsOf(0))).toBe(1500);
	// Instant collapse: the whole turn must settle far below the 3.2s budget.
	expect(elapsed).toBeLessThan(2_000);

	// Regression (REV-1): under reduced motion the instant branch must still
	// orient each cube to its rolled face (2 → rotateX(-90deg), 5 → rotateX(90deg)).
	const styles = await page
		.locator(".die")
		.evaluateAll((els) => els.map((el) => el.getAttribute("style") ?? ""));
	expect(styles).toHaveLength(2);
	const faceTwoX = FACE_ROTATION_X[2];
	const faceFiveX = FACE_ROTATION_X[5];
	const faceTwoY = FACE_ROTATION_Y[2];
	const faceFiveY = FACE_ROTATION_Y[5];
	expect(styles[0]).toContain(`rotateX(${faceTwoX}deg)`);
	expect(styles[1]).toContain(`rotateX(${faceFiveX}deg)`);
	expect(styles[0]).toContain(`rotateY(${faceTwoY}deg)`);
	expect(styles[1]).toContain(`rotateY(${faceFiveY}deg)`);

	expect(errors).toEqual([]);
});
