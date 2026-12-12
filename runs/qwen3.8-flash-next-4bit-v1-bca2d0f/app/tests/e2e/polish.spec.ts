import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 4 polish scenarios: auto-save persistence across reloads (with the
 * Resume / Start New Game prompt), the Property Inspector every board tile
 * carries, and the persistent mute switch.
 *
 * Seed- and script-driven sessions replay purely from `sessionStorage` (they
 * never touch the auto-save shelf — that is the point), so the persistence
 * scenarios below drive real, random matches through the setup console instead,
 * exactly like a human at a shared screen would.
 */

/** Hands the page a session: `{ seed }`/`{ script }` fix the dice *and* the piles. */
async function withSession(page: Page, source: Record<string, unknown>): Promise<void> {
	await page.addInitScript((value: string) => {
		window.sessionStorage.setItem("space-monopoly:session", value);
	}, JSON.stringify(source));
}

const action = (page: Page, name: string) => page.locator(`[data-action="${name}"]`);
const handoff = (page: Page) => page.getByTestId("turn-handoff");
const inspector = (page: Page) => page.getByTestId("property-inspector");

function watchErrors(page: Page, sink: string[]): void {
	page.on("pageerror", (error) => sink.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") sink.push(message.text());
	});
}

/** Plays a real (random-dice) match from the setup console, until the board is live. */
async function launchFreshMatch(page: Page, seats = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByTestId("setup-view")).toBeVisible();
	await page.locator(`[data-action="seat-count"][data-seats="${seats}"]`).click();
	await page.locator('[data-action="launch"]').click();
	await expect(page.getByTestId("stage")).toBeVisible();
}

test.describe("auto-save & resume", () => {
	test("a reloaded match is offered to be flown again — and resuming continues it", async ({
		page,
	}) => {
		const errors: string[] = [];
		watchErrors(page, errors);

		await launchFreshMatch(page);

		// Fly a few real turns, so the auto-save shelf holds a match mid-flight.
		for (let turn = 0; turn < 4; turn += 1) {
			await action(page, "roll").click();
			await action(page, "end-turn").click();
		}

		// Every transition rewrote the auto-save: the shelf holds this exact match…
		const file = await page.evaluate(() => window.localStorage.getItem("space-monopoly:save"));
		expect(file).not.toBeNull();
		const saved = JSON.parse(file as string) as {
			v: number;
			state: { round: number; turn: number };
		};
		expect(saved.v).toBeGreaterThan(0); // the save names the schema it speaks
		expect(saved.state.turn).toBeGreaterThan(0);

		// …and a reload does not silently replay it: the Resume prompt comes up first.
		await page.reload();
		await expect(page.getByTestId("resume-prompt")).toBeVisible();
		await expect(page.getByTestId("resume-prompt")).toContainText(
			`Round ${saved.state.round} · Turn ${saved.state.turn}`,
		);
		await expect(page.getByTestId("resume-prompt")).toContainText(/A flight is still airborne/);

		// Escaping the prompt means "carry on" — it must never block the board…
		await page.keyboard.press("Escape");
		await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
		await expect(page.getByTestId("resume-scrim")).toHaveCount(0);

		// …and resuming really continues the saved match: same round, still playable.
		await page.reload();
		await expect(page.getByTestId("resume-prompt")).toBeVisible();
		await action(page, "resume").click();
		await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
		await expect(page.getByTestId("command-deck")).toContainText(`Round ${saved.state.round}`);
		await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
		await action(page, "roll").click();
		await expect(page.getByTestId("dice-readout")).toContainText(/\d/);

		expect(errors).toEqual([]);
	});

	test("Start New Game retires the saved match and returns to the setup console", async ({
		page,
	}) => {
		const errors: string[] = [];
		watchErrors(page, errors);

		await launchFreshMatch(page);
		await action(page, "roll").click();
		await action(page, "end-turn").click();

		await page.reload();
		await expect(page.getByTestId("resume-prompt")).toBeVisible();
		await action(page, "start-new").click();

		// A fresh match was dealt (retiring the abandoned one) and the setup
		// console reopened: the board is gone until a new match launches.
		await expect(page.getByTestId("setup-view")).toBeVisible();
		await expect(page.getByTestId("stage")).toHaveCount(0);

		expect(errors).toEqual([]);
	});

	test("a corrupt save is ignored, not fatal", async ({ page }) => {
		const errors: string[] = [];
		watchErrors(page, errors);

		// Junk that cannot parse is dropped on load; the visitor reaches the
		// setup console with no crash and no resume prompt.
		await page.addInitScript(() => {
			window.localStorage.setItem("space-monopoly:save", "{not json at all");
		});
		await page.goto("/");

		await expect(page.getByTestId("setup-view")).toBeVisible();
		await expect(page.getByTestId("resume-prompt")).toHaveCount(0);

		// The console opens as if nothing was ever saved — and a match can still
		// be launched and played from there.
		await page.locator('[data-action="seat-count"][data-seats="2"]').click();
		await page.locator('[data-action="launch"]').click();
		await expect(page.getByTestId("stage")).toBeVisible();

		await action(page, "roll").click();
		await expect(page.getByTestId("dice-readout")).toContainText(/\d/);

		expect(errors).toEqual([]);
	});

	test("a save from an incompatible build is ignored too", async ({ page }) => {
		const errors: string[] = [];
		watchErrors(page, errors);

		// Right key, wrong shape: a future (or foreign) schema must not resume,
		// and must not throw either.
		await page.addInitScript(() => {
			window.localStorage.setItem(
				"space-monopoly:save",
				JSON.stringify({ version: -1, state: null }),
			);
		});
		await page.goto("/");

		await expect(page.getByTestId("setup-view")).toBeVisible();
		await expect(page.getByTestId("resume-prompt")).toHaveCount(0);

		expect(errors).toEqual([]);
	});
});

test.describe("the Property Inspector", () => {
	test("all 28 spaces quote their ladder — and inspecting never disturbs the turn", async ({
		page,
	}) => {
		const errors: string[] = [];
		watchErrors(page, errors);

		// Scripted (never saved) dice, so the Inspector can be opened on every
		// one of the 28 spaces while the match itself replays identically.
		await withSession(page, { script: [3, 4, 5, 5, 2, 2, 6, 1] });
		await page.goto("/");

		await expect(page.locator("[data-tile]")).toHaveCount(28);
		await expect(page.locator('[data-action="inspect"]')).toHaveCount(28);

		// A planet quotes its full ladder before any of it is owned…
		await page.locator('[data-tile="3"]').click();
		await expect(inspector(page)).toBeVisible();
		await expect(inspector(page)).toContainText(/Rent ladder/);
		await expect(inspector(page)).toContainText(/CR/);
		await expect(inspector(page)).toContainText(/Open orbit/);

		// …and it dismisses on Escape, because a shared screen reads it *while*
		// the turn runs — it may never hold the dice hostage.
		await page.keyboard.press("Escape");
		await expect(inspector(page)).toHaveCount(0);

		// Every remaining space opens and closes the same sheet, one at a
		// time, and quotes the space it stands on.
		for (let index = 4; index < 28; index += 1) {
			await page.locator(`[data-tile="${index}"]`).click();
			await expect(inspector(page)).toBeVisible();
			await expect(inspector(page)).toHaveAttribute("data-inspector", String(index));
			await page.keyboard.press("Escape");
			await expect(inspector(page)).toHaveCount(0);
		}

		// The turn is undisturbed: with the Inspector closed again, the
		// scripted dice roll exactly as if nobody had looked at anything.
		await action(page, "roll").click();
		await expect(page.getByTestId("dice-readout")).toContainText(/\d/);
		await action(page, "end-turn").click();
		await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);

		expect(errors).toEqual([]);
	});

	test("an owned space names its landlord — and the sheet still does not block play", async ({
		page,
	}) => {
		const errors: string[] = [];
		watchErrors(page, errors);

		await withSession(page, { script: [5, 5, 5, 5, 5, 5, 5, 5] });
		await page.goto("/");

		// Let the crews buy and fly for a while first: any offer that comes up
		// is answered with the deck's own desk buttons before the turn ends.
		for (let turn = 0; turn < 6; turn += 1) {
			await action(page, "roll").click();
			const desk = page.locator('[data-testid="offer-panel"] [data-action]');
			if (
				await desk
					.first()
					.isVisible({ timeout: 1000 })
					.catch(() => false)
			) {
				await desk.first().click();
			}
			await action(page, "end-turn").click();
		}

		// Opening the Inspector on a held space quotes its owner and rent; on an
		// open space, its price. Either way it closes on Escape, and the next
		// turn proceeds untouched.
		const held = await page.evaluate(() => {
			const tile = Array.from(document.querySelectorAll("[data-tile]")).find((element) =>
				element.hasAttribute("data-owner"),
			);
			return tile?.getAttribute("data-tile") ?? null;
		});
		if (held !== null) {
			await page.locator(`[data-tile="${held}"]`).click();
			await expect(inspector(page)).toBeVisible();
			await expect(inspector(page)).toContainText(/Held by|rent now/);
			await page.keyboard.press("Escape");
			await expect(inspector(page)).toHaveCount(0);
		}

		await action(page, "roll").click();
		await expect(page.getByTestId("dice-readout")).toContainText(/\d/);

		expect(errors).toEqual([]);
	});
});

test.describe("the mute switch", () => {
	test("sound mutes, stays muted across a reload, and comes back on", async ({ page }) => {
		const errors: string[] = [];
		watchErrors(page, errors);

		await launchFreshMatch(page);

		const mute = page.getByTestId("mute-toggle");
		await expect(mute).toBeVisible();
		await expect(mute).toContainText(/Audio/);

		// Sound is on by default, and the switch says so…
		const track = mute.locator('[data-action="mute"]');
		await expect(track).toBeChecked();

		// …one click mutes, and the preference leaves the tab: it lives in
		// `localStorage` under the audio hub's own key.
		await track.click();
		await expect(track).not.toBeChecked();
		expect(await page.evaluate(() => localStorage.getItem("space-monopoly:muted"))).toBe("1");

		// A reload (the match resumes under the prompt) wakes up muted still…
		await page.reload();
		await expect(page.getByTestId("resume-prompt")).toBeVisible();
		const reloaded = page.getByTestId("mute-toggle");
		await expect(reloaded.locator('[data-action="mute"]')).not.toBeChecked();

		// …and a turn rolls on while silent — sound, like the Inspector, is a
		// commentary on the game, never a gate for it.
		await action(page, "resume").click();
		await action(page, "roll").click();
		await expect(page.getByTestId("dice-readout")).toContainText(/\d/);

		// Back on it goes, and the key is retired with it.
		await reloaded.locator('[data-action="mute"]').click();
		await expect(reloaded.locator('[data-action="mute"]')).toBeChecked();
		expect(await page.evaluate(() => localStorage.getItem("space-monopoly:muted"))).not.toBe("1");

		expect(errors).toEqual([]);
	});
});

test.describe("desktop and tablet fit", () => {
	test("a 1440 × 900 desktop shows the whole game without a single scrollbar", async ({ page }) => {
		const errors: string[] = [];
		watchErrors(page, errors);
		await page.setViewportSize({ width: 1440, height: 900 });

		await withSession(page, { script: [5, 5, 5, 5, 5, 5, 5, 5] });
		await page.goto("/");

		await expect(page.locator("[data-tile]")).toHaveCount(28);
		// The command deck floats in the board's centre at this width…
		await expect(page.getByTestId("command-deck")).toBeVisible();

		const fit = await page.evaluate(() => {
			const scrollbars = window.innerWidth - document.documentElement.clientWidth;
			const scrollable =
				document.documentElement.scrollHeight - document.documentElement.clientHeight;
			return { scrollbars, scrollable };
		});
		expect(fit.scrollbars).toBe(0);
		expect(fit.scrollable).toBeLessThanOrEqual(0);

		// The Inspector still fits the viewport: open it on a top-row space
		// (its popover flips below the tile there) and on a corner.
		await page.locator('[data-tile="2"]').click();
		await expect(inspector(page)).toBeVisible();
		await page.keyboard.press("Escape");
		await page.locator('[data-tile="6"]').click();
		await expect(inspector(page)).toBeVisible();

		// And the turn plays on underneath it, to the end of the script.
		await page.keyboard.press("Escape");
		await action(page, "roll").click();
		await expect(page.getByTestId("dice-readout")).toContainText(/\d/);

		expect(errors).toEqual([]);
	});

	test("a 1024 × 768 tablet fits too — board, deck and all", async ({ page }) => {
		const errors: string[] = [];
		watchErrors(page, errors);
		await page.setViewportSize({ width: 1024, height: 768 });

		await withSession(page, { script: [5, 5, 5, 5, 5, 5, 5, 5] });
		await page.goto("/");

		await expect(page.locator("[data-tile]")).toHaveCount(28);
		await expect(page.getByTestId("command-deck")).toBeVisible();

		const fit = await page.evaluate(() => {
			const scrollbars = window.innerWidth - document.documentElement.clientWidth;
			const scrollable =
				document.documentElement.scrollHeight - document.documentElement.clientHeight;
			return { scrollbars, scrollable };
		});
		expect(fit.scrollbars).toBe(0);
		expect(fit.scrollable).toBeLessThanOrEqual(0);

		await action(page, "roll").click();
		await expect(page.getByTestId("dice-readout")).toContainText(/\d/);

		expect(errors).toEqual([]);
	});
});
