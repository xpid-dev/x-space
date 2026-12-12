import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 3 card scenarios: the two draw piles, the Dialog that presents a
 * drawn card, and the quiet turn-handoff that keeps a shared screen honest about
 * who flew and whose turn is active now.
 *
 * Both the dice and the card order come from the injected session, so every
 * landing, card and escape below replays identically on any machine.
 */

/** Hands the page a session: `{ seed }` fixes the dice *and* the shuffled piles. */
async function withSession(page: Page, source: Record<string, unknown>): Promise<void> {
	await page.addInitScript((value: string) => {
		window.sessionStorage.setItem("space-monopoly:session", value);
	}, JSON.stringify(source));
}

const effect = (page: Page) => page.getByTestId("card-effect");
const handoff = (page: Page) => page.getByTestId("turn-handoff");
const action = (page: Page, name: "roll" | "end-turn") => page.locator(`[data-action="${name}"]`);

/** Markers painted on one space; `mainOnly` skips the faded travel ghosts. */
const markersOn = (page: Page, space: number, mainOnly = false) =>
	page.locator(
		`[data-tile="${space}"] [data-token]${mainOnly ? ":not([data-token-kind='ghost'])" : ""}`,
	);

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

test("a draw presents its card as a card, and the deck never waits for it", async ({ page }) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	// Seed 4242 deals: Gravity Surge (a gravity pit *and* a 40 CR repair bill),
	// then Solar Flare, and the pile order is the same on every machine.
	await withSession(page, {
		seed: 4242,
		script: [2, 2, 2, 2, 2, 2],
		playerCount: 2,
	});
	await page.goto("/");

	// A harness hands the page a configured match, so the setup console is
	// skipped — but a real visitor arriving with no session gets it instead.
	await expect(page.getByTestId("setup-view")).toHaveCount(0);

	// Turn 1 — P1 is dragged into the Event Horizon and billed 40 CR for the
	// privilege, all of it decided by the Anomaly card it just drew.
	await action(page, "roll").click();
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expect(effect(page)).toContainText("Pay 40 CR in repairs.");
	await expect(effect(page)).toContainText("Dragged into the Black Hole, where you are trapped");
	// The pit still holds P1, one marker in its own sub-grid slot.
	await expect(markersOn(page, 14)).toHaveCount(1);
	await expectNoStacking(page);
	await action(page, "end-turn").click();

	// The handover line survives the hand-over (one line per screen, never
	// covering a button) so the next pilot can read the table before deciding.
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expect(handoff(page)).toHaveCount(1);

	// Turn 2 — P2 hops onto the Anomaly pile (Sector D8) and draws Solar Flare,
	// which charges it nothing at all because it owns no Outposts.
	await action(page, "roll").click();
	await expect(effect(page)).toContainText("You own no Outposts, so there is nothing to tax.");
	await expect(markersOn(page, 4, true)).toHaveCount(1);
	await expect(markersOn(page, 14, true)).toHaveCount(1);
	await expectNoStacking(page);
	await action(page, "end-turn").click();

	// Turn 3 — P1 rolls doubles (2+2) and is flown clear of the pit, into the
	// Anomaly pile on the far side of the board. Nobody has to answer the card
	// before the die moves on, so the deck hands straight over.
	await action(page, "roll").click();
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expect(effect(page)).toHaveCount(0);
	await expect(markersOn(page, 18, true)).toHaveCount(1);
	await expectNoStacking(page);
	await action(page, "end-turn").click();

	// Turn 4 — by now the pit is empty, and nobody is stacked on anybody else.
	await expect(markersOn(page, 14)).toHaveCount(0);
	await expect(markersOn(page, 18, true)).toHaveCount(1);
	await expect(markersOn(page, 4, true)).toHaveCount(1);
	await expectNoStacking(page);

	expect(errors).toEqual([]);
});

test("a card that bills a crew, and a card that throws it backwards, both replay exactly", async ({
	page,
}) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	// Seed 20260210: Perimeter Breach (an 80 CR repair bill), then Gravity Lens —
	// 50 CR from the bank *and* two spaces backwards, onto Venus (Sector F8).
	await withSession(page, {
		seed: 20260210,
		script: [2, 2, 2, 2],
		playerCount: 2,
	});
	await page.goto("/");

	// Turn 1 — P1 hops to the Anomaly pile (Sector D8) and is billed 80 CR for
	// the trouble, which the command deck quotes verbatim.
	await action(page, "roll").click();
	await expect(effect(page)).toContainText("Pay 80 CR in repairs.");
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expect(markersOn(page, 4, true)).toHaveCount(1);
	await expectNoStacking(page);
	await action(page, "end-turn").click();

	// Turn 2 — P2 hops onto the same pile, draws Gravity Lens (50 CR from the
	// bank and a two-space retreat), and drops two spaces behind P1.
	await action(page, "roll").click();
	await expect(effect(page)).toContainText("Collect 50 CR from the bank.");
	await expect(handoff(page)).toContainText(/Sector [A-H][1-8]/);
	await expect(effect(page)).toContainText("Fall back 2 spaces to Venus.");

	// P1 is still on the Anomaly pile it drew on, and P2 dropped out of the
	// chase two spaces behind it — one marker each, in two separate sub-grid slots.
	await expect(markersOn(page, 4, true)).toHaveCount(1);
	await expect(markersOn(page, 2, true)).toHaveCount(1);
	await expectNoStacking(page);
	await action(page, "end-turn").click();

	expect(errors).toEqual([]);
});
