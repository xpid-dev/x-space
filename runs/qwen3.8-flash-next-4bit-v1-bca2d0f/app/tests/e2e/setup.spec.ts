import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 3 setup scenarios: the New Game Setup screen (crew size, custom
 * pilots, paint jobs and hulls, and the optional Fast-Pace Modifiers) and the
 * replay / new-game buttons that let one shared screen start a fresh match.
 *
 * As everywhere in the browser suite, `{ seed }`/`{ script }` sessions replay
 * identically on any machine — and a session handed to the harness skips the
 * setup console, which is what `cards.spec.ts` relies on.
 */

/** Hands the page a session: `{ seed }`/`{ script }` fix the dice *and* the piles. */
async function withSession(page: Page, source: Record<string, unknown>): Promise<void> {
	await page.addInitScript((value: string) => {
		window.sessionStorage.setItem("space-monopoly:session", value);
	}, JSON.stringify(source));
}

const action = (page: Page, name: string) => page.locator(`[data-action="${name}"]`);
const handoff = (page: Page) => page.getByTestId("turn-handoff");

/** Ship markers painted on a space. */
const markersOn = (page: Page, space: number) =>
	page.locator(`[data-tile="${space}"] [data-token]`);

/** No space may hold more than four markers, nor two markers in one sub-grid slot. */
async function expectNoStacking(page: Page): Promise<void> {
	const clusters = await page.evaluate(() =>
		Array.from(document.querySelectorAll("[data-tile]")).map((tile) =>
			Array.from(tile.querySelectorAll("[data-token]")).map((marker) =>
				marker.getAttribute("data-slot"),
			),
		),
	);
	for (const slots of clusters) {
		expect(slots.length).toBeLessThanOrEqual(4);
		expect(new Set(slots).size).toBe(slots.length);
	}
}

function watchErrors(page: Page, sink: string[]): void {
	page.on("pageerror", (error) => sink.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") sink.push(message.text());
	});
}

test("a session handed to the harness skips the setup console", async ({ page }) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	await withSession(page, {
		seed: 4242,
		script: [2, 2, 2, 2, 2, 2],
		playerCount: 2,
	});
	await page.goto("/");

	// A configured match goes straight to the board, with one quiet handover
	// line naming the sector — never covering a button.
	await expect(page.getByTestId("setup-view")).toHaveCount(0);
	await expect(page.getByTestId("stage")).toBeVisible();
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);

	// Two crews were configured, so exactly two markers are still on Earth, in
	// two separate sub-grid slots.
	await expect(markersOn(page, 0)).toHaveCount(2);
	await expectNoStacking(page);

	await action(page, "roll").click();
	await expect(page.getByTestId("dice-readout")).toContainText("4");
	await action(page, "end-turn").click();

	// Replay re-deals the same scripted match (same dice, same card order), so a
	// shared screen can rewatch a run without reloading the page.
	await action(page, "replay").click();
	await expect(page.getByTestId("setup-view")).toHaveCount(0);
	await expect(page.getByTestId("stage")).toBeVisible();
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expect(markersOn(page, 0)).toHaveCount(2);
	await expectNoStacking(page);

	expect(errors).toEqual([]);
});

test("a visitor with no session gets the setup console, and can launch from it", async ({
	page,
}) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	await page.goto("/");

	// A real visitor arrives on the setup console, not on the board.
	await expect(page.getByTestId("setup-view")).toBeVisible();

	// Pick a two-pilot match…
	await page.locator('[data-action="seat-count"][data-seats="2"]').click();
	await expect(page.getByTestId("pilot-seat")).toHaveCount(2);

	// …name both pilots, then paint seat 1 in ember and fly it as a Wraith…
	await page.locator('[data-pilot-name="1"]').fill("Nova");
	await page.locator('[data-pilot-name="2"]').fill("Vex");
	await page.locator('[data-pilot-hue="1"][data-hue="ember"]').click();
	await page.locator('[data-pilot-class="1"][data-class="rogue"]').click();

	// …and launch.
	await page.locator('[data-action="launch"]').click();

	await expect(page.getByTestId("setup-view")).toHaveCount(0);
	await expect(page.getByTestId("stage")).toBeVisible();

	// The two custom handles reach the board, in two separate sub-grid slots:
	// seat 1 in its chosen paint job and silhouette, seat 2 in the stock ones.
	await expect(page.getByTestId("roster")).toContainText(/Nova/);
	await expect(page.getByTestId("roster")).toContainText(/Vex/);
	await expect(markersOn(page, 0)).toHaveCount(2);
	await expect(page.locator('[data-tile="0"] [data-token][data-token-hull="wraith"]')).toHaveCount(
		1,
	);
	await expectNoStacking(page);

	expect(errors).toEqual([]);
});

test("the optional Fast-Pace Modifiers are switched on and priced in words", async ({ page }) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	await page.goto("/");

	// The rules summary prices the match before anybody launches it.
	await expect(page.getByTestId("rules-summary")).toContainText(/40 rounds/);

	await page.locator('[data-modifier="quickStart"]').click();
	await page.locator('[data-modifier="turnLimit"]').click();
	await page.locator('[data-modifier="hostileTakeover"]').click();

	// A Turn Limit match is decided on net worth after twenty rounds, not on
	// credits after forty — and the setup screen quotes that in the same words
	// the command deck will use later.
	await expect(page.getByTestId("rules-summary")).toContainText(/20 rounds/);
	await expect(page.getByTestId("rules-summary")).toContainText(/net worth/);

	await page.locator('[data-action="launch"]').click();

	await expect(page.getByTestId("stage")).toBeVisible();
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expectNoStacking(page);

	expect(errors).toEqual([]);
});

test("the command deck offers a way back to the setup console", async ({ page }) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	await withSession(page, {
		seed: 20260210,
		script: [2, 2, 2, 2],
		playerCount: 4,
	});
	await page.goto("/");

	await action(page, "roll").click();
	await action(page, "end-turn").click();

	// New Game takes the table back to the setup console…
	await action(page, "new-game").click();
	await expect(page.getByTestId("setup-view")).toBeVisible();
	await expect(page.getByTestId("stage")).toHaveCount(0);

	// …and Launch flies a stock match from there, with the handover line back on
	// the board and nobody's markers left behind.
	await page.locator('[data-action="launch"]').click();
	await expect(page.getByTestId("stage")).toBeVisible();
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expect(markersOn(page, 0)).toHaveCount(4);
	await expectNoStacking(page);

	expect(errors).toEqual([]);
});
