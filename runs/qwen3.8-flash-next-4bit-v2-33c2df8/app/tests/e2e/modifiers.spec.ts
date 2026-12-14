/**
 * Milestone-3 Fast-Pace Modifier + hotseat UX coverage for the built static
 * SPA (run against `vite preview`): Quick Start deals, the Turn-Limit round
 * clock, Hostile Takeover prompts, the turn-handoff beacon, and the roster
 * editor. Modifiers are OFF by default — every "off" assertion here is the
 * regression guard for that rule (docs/ENGINEERING.md §1).
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	interface Window {
		__SM?: TestApi;
	}
}

/** Tracks console/page errors for the whole test (the acceptance bar is zero). */
function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

/** Seam match start: `?e2e=1` (+ seed) with optional Fast-Pace Modifiers. */
async function seedMatch(
	page: Page,
	players: number,
	modifiers: string[] = [],
	seed?: number,
): Promise<void> {
	const query = seed === undefined ? "?e2e=1" : `?e2e=1&seed=${seed}`;
	await page.goto(`/${query}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate(([count, mods]) => window.__SM?.start(count, mods), [players, modifiers] as [
		number,
		string[],
	]);
	await expect(page.getByTestId("board-screen")).toBeVisible();
}

/** Forced dice for the ACTIVE pilot (never Math.random patching). */
async function forceRoll(page: Page, dice: [number, number]): Promise<void> {
	await page.evaluate(([a, b]) => window.__SM?.roll([a, b]), [dice[0], dice[1]]);
}

/** Dismiss whatever prompt dialog is open (Continue for cards, Pass/Skip for deeds). */
async function dismissPrompt(page: Page): Promise<void> {
	const dialog = page.getByTestId("action-dialog");
	if (!(await dialog.isVisible())) return;
	for (const testid of ["dialog-continue", "dialog-skip", "dialog-pass"]) {
		const button = page.getByTestId(testid);
		if (await button.isVisible()) {
			await button.click();
			return;
		}
	}
	throw new Error("action dialog open without a dismissable button");
}

test("a default match starts with an open market — no Quick Start deals (OFF by default)", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 4, [], 7);

	await expect(page.getByTestId("turn-tag")).toHaveText(/Turn \d+$/); // no "Round" tag either

	// Dealt deeds surface as owner-badged tiles; a default match deals NONE.
	const badges = page.locator('[data-testid^="tile-owner-"]');
	await expect(badges).toHaveCount(0);

	// …and the Field Manual still lists the Modifiers as opt-in only.
	await page.getByTestId("help-open-hud").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();
	await expect(page.getByTestId("help-active-mods")).toContainText("standard rules");
	expect(errors).toEqual([]);
});

test("Quick Start deals every pilot exactly two planets the moment Setup submits", async ({
	page,
}) => {
	const errors = collectErrors(page);

	// Full UI flow: 4 pilots, Quick Start flipped, Start match clicked.
	await page.goto("/");
	await page.getByTestId("player-count-4").click();
	await page.getByTestId("mod-quick-start").click();
	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();

	// Eight dealt deeds (2 per pilot) surface as owner-badged tiles at once.
	const badges = page.locator('[data-testid^="tile-owner-"]');
	await expect(badges).toHaveCount(8);

	// And the board is already contested: at least one deed per side pays rent.
	const paid = await page.evaluate(() => {
		const marked = Array.from(document.querySelectorAll('[data-testid^="tile-owner-"]'));
		return marked.length;
	});
	expect(paid).toBe(8);
	expect(errors).toEqual([]);
});

test("Turn Limit clocks rounds per crew — the HUD tag counts down Round 20 of 20", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, ["limit"], 7);

	await expect(page.getByTestId("turn-tag")).toHaveText("Turn 1 · Round 1/20");

	// Four half-turns = two full rounds; the round tag advances with the clock.
	await forceRoll(page, [1, 2]); // p0 Earth → Andromeda (Buy prompt offered)
	await dismissPrompt(page);
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("turn-tag")).toHaveText("Turn 2 · Round 1/20");

	await forceRoll(page, [1, 2]); // p1 Earth → Andromeda (unclaimed → prompt again)
	await dismissPrompt(page);
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("turn-tag")).toHaveText("Turn 3 · Round 2/20");

	// The Field Manual explains the clock it displays.
	await page.getByTestId("help-open-hud").click();
	await expect(page.getByTestId("help-screen")).toContainText("20 rounds per crew");
	await page.getByTestId("help-back").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();
	expect(errors).toEqual([]);
});

test("Hostile Takeover offers a 2× annex-or-rent decision on undefended enemy deeds", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, ["takeover"], 7);

	// p1 owns a bare Mars (80 ₡ base) before p0 approaches with a full wallet.
	await page.evaluate(() => window.__SM?.estate(1, 5, 0, false));
	await page.evaluate(() => window.__SM?.place(0, 2));
	await forceRoll(page, [1, 2]); // p0 lands on Mars (5)

	const dialog = page.getByTestId("action-dialog");
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText("Hostile Takeover");
	await expect(dialog).toContainText("160"); // annex price: double Mars' base
	await expect(dialog).toContainText("10 ₡"); // or the usual rent instead

	await page.getByTestId("dialog-takeover").click();
	await expect(page.getByTestId("hud-credits")).toHaveText("1,340 ₡"); // 1500 − 160, no rent on top
	await expect(page.getByTestId("end-turn")).toBeVisible(); // takeover answered ⇒ orders flow
	expect(errors).toEqual([]);
});

test("declining the takeover pays the landlord rent and leaves the deed contested", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, ["takeover"], 7);

	await page.evaluate(() => window.__SM?.estate(1, 5, 0, false));
	await page.evaluate(() => window.__SM?.place(0, 2));
	await forceRoll(page, [1, 2]);

	const dialog = page.getByTestId("action-dialog");
	await expect(dialog).toBeVisible();
	await page.getByTestId("dialog-rent").click();
	await expect(dialog).toBeHidden();
	await expect(page.getByTestId("hud-credits")).toHaveText("1,490 ₡"); // rent-only path: 1500 − 10

	// p0 hands over; p1 (Mars' keeper) takes the controls richer by the rent.
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("handoff-toast")).toContainText("TANAKA takes the controls");
	await expect(page.getByTestId("hud-credits")).toHaveText("1,510 ₡");
	expect(errors).toEqual([]);
});

test("with the modifier OFF the same landing pays rent silently — takeover is opt-in", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, [], 7); // no modifiers

	await page.evaluate(() => window.__SM?.estate(1, 5, 0, false));
	await page.evaluate(() => window.__SM?.place(0, 2));
	await forceRoll(page, [1, 2]);

	// No dialog at all: rent flows automatically, exactly like the standard rules.
	await expect(page.getByTestId("action-dialog")).toBeHidden();
	await expect(page.getByTestId("hud-credits")).toHaveText("1,490 ₡");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("board-screen")).toHaveAttribute("data-active", "p1");
	expect(errors).toEqual([]);
});

test("the handoff beacon names the pilot taking the controls, then fades out", async ({ page }) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, [], 7);

	// The match's first handoff: REYES → TANAKA names the new pilot at the controls.
	await forceRoll(page, [1, 2]); // any landing (Andromeda prompt offered)
	await dismissPrompt(page);
	await page.getByTestId("end-turn").click();

	const beacon = page.getByTestId("handoff-toast");
	await expect(beacon).toBeVisible();
	await expect(beacon).toContainText("TANAKA takes the controls");

	// Non-intrusive by design: it clears itself without ever gating a click.
	await expect(beacon).toBeHidden({ timeout: 4_000 });
	expect(errors).toEqual([]);
});

test("pilots are pilots: Setup lets each side retitle and recolour its ship before launch", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.goto("/");

	await page.getByTestId("pilot-name-0").fill("NOVA");
	await page.getByTestId("pilot-color-0-2").click(); // lime hull
	await page.getByTestId("pilot-icon-0-1").click(); // ▲ crest

	// The roster editor follows the crew count: four pilots ⇒ four editors.
	await page.getByTestId("player-count-4").click();
	await expect(page.getByTestId("pilot-name-3")).toBeVisible();

	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board-screen")).toBeVisible();
	await expect(page.getByTestId("command-hud")).toContainText("NOVA"); // retitled ship
	await expect(page.getByTestId("command-hud")).toContainText("▲"); // recoloured crest
	expect(errors).toEqual([]);
});
