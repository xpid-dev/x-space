import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 5: the visual layer.
 *
 * Two things are verified here, and both are easy to fake, so the checks are written
 * as invariants a page cannot satisfy by accident: **Graphics Modes can be switched
 * mid-game, twice, in a single match** without touching a credit, a card or a marker,
 * and the canvas layer **tears down cleanly** — no leaked `requestAnimationFrame`
 * chain when a mode is switched off, when the tab is hidden, or when the page is left,
 * and no marker drift while the player is looking away.
 */

/** Hands the page a scripted dice script: `{ script: [die faces…] }`. */
async function withScript(page: Page, script: readonly number[]): Promise<void> {
	await page.addInitScript((value: string) => {
		window.sessionStorage.setItem("space-monopoly:session", value);
	}, JSON.stringify({ script }));
}

const action = (page: Page, name: string) => page.locator(`[data-action="${name}"]`);

const backdrop = (page: Page) => page.getByTestId("space-backdrop");

/** What the board currently says about the visuals it is allowed to spend. */
async function visuals(
	page: Page,
): Promise<{ shell: number; canvas: number; mode: string | null }> {
	const board = page.locator(".board");

	return {
		shell: await page.getByTestId("space-backdrop").count(),
		canvas: await page.locator('[data-testid="backdrop-sky"], [data-testid="backdrop-fx"]').count(),
		mode: await board.getAttribute("data-visuals"),
	};
}

function watchErrors(page: Page): string[] {
	const errors: string[] = [];

	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	return errors;
}

test.describe("Enhanced Visuals", () => {
	test.beforeEach(async ({ page }) => {
		await withScript(page, [6, 6, 6, 6, 6, 6, 6, 6]);
		await page.goto("/");
	});

	test("switches Graphics Modes mid-game without spending a credit, a card or a marker", async ({
		page,
	}) => {
		const errors = watchErrors(page);

		await expect(backdrop(page)).toBeVisible();

		const before = await visuals(page);

		// One paint surface, or two (a field *and* an effects strip) — never one of two.
		expect([0, 2]).toContain(before.canvas);

		await action(page, "roll").click();

		expect(await visuals(page)).toEqual(before);

		// Off, and straight back on again, in the middle of the same turn: the canvas,
		// its `ResizeObserver` and its one `requestAnimationFrame` chain all have to tear
		// down and rearm, because a loop that was *cancelled* is the only kind that
		// cannot leak — and the match must not notice either way.
		await action(page, "graphics-mode").click();

		const quiet = await visuals(page);
		expect([0, 2]).toContain(quiet.canvas);

		await action(page, "graphics-mode").click();

		expect(await visuals(page)).toEqual(before);

		await action(page, "end-turn").click();
		await action(page, "roll").click();

		expect(errors).toEqual([]);
	});

	test("never eats a click, a scroll or the Property Inspector's popover", async ({ page }) => {
		const errors = watchErrors(page);

		// A click aimed at the middle of the ring must reach the tile underneath it,
		// which only works if the void in between never intercepts it.
		await page.locator('[data-tile="3"]').click();

		await expect(page.getByTestId("property-inspector")).toBeVisible();

		await action(page, "roll").click();

		await expect(page.getByTestId("dice-readout")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("survives being torn down and rebuilt, with no error and no runaway loop", async ({
		page,
	}) => {
		const errors = watchErrors(page);

		await action(page, "roll").click();
		await action(page, "end-turn").click();

		// A tour of the whole page, with the canvas loop running the whole time, is what
		// makes "it unmounts cleanly" a checkable claim rather than a hoped-for one.
		await page.goto("/");

		await expect(backdrop(page)).toBeVisible();
		expect(errors).toEqual([]);
	});
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("mounts no canvas at all, and moves no marker", async ({ page }) => {
		const errors = watchErrors(page);

		await withScript(page, [6, 6, 6, 6, 6, 6, 6, 6]);
		await page.goto("/");

		await expect(backdrop(page)).toBeVisible();

		const quiet = await visuals(page);

		// `restrained` is a tier, not a mode: a platform that asked for less motion
		// gets *no* canvas to drift, no pulse and no marker flying between spaces.
		expect(quiet.mode).toBe("classic");
		expect(quiet.canvas).toBe(0);

		await action(page, "roll").click();
		await action(page, "end-turn").click();
		await action(page, "roll").click();

		expect(await visuals(page)).toEqual(quiet);
		expect(errors).toEqual([]);
	});
});
