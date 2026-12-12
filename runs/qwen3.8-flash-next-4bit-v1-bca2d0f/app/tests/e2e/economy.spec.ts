import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 2 economy scenarios: buying, rent transfers, ownership markers and
 * the liquidation desk. The dice come from `scriptRng` (one scripted face per
 * die, cycled) injected through `sessionStorage`, so every roll below replays
 * identically on any machine.
 */

/** Hands the page a session source: `{ script }` (faces) or `{ seed }`. */
async function withSession(page: Page, source: Record<string, unknown>): Promise<void> {
	await page.addInitScript((value: string) => {
		window.sessionStorage.setItem("space-monopoly:session", value);
	}, JSON.stringify(source));
}

const action = (page: Page, name: "roll" | "end-turn" | "resolve" | "pass" | "bankrupt") =>
	page.locator(`[data-action="${name}"]`);

const feed = (page: Page) => page.getByTestId("event-feed");

/**
 * One whole turn without answering anything: fly, then hand the die over (an
 * unanswered debt is settled on the way out, exactly like the Resolve button —
 * this is the path that must never stall the round-robin).
 */
async function flyOn(page: Page): Promise<void> {
	await action(page, "roll").click();
	await action(page, "end-turn").click();
}

function watchErrors(page: Page, sink: string[]): void {
	page.on("pageerror", (error) => sink.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") sink.push(message.text());
	});
}

test("landings buy and pay rent: markers, ledger lines and the money that moves", async ({
	page,
}) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	// Four turns, two per crew: Earth → Jupiter (6+6), Earth → Jupiter (6+6),
	// Jupiter → Titan (2+2) twice. Titan sits beside the empty Event Horizon.
	await withSession(page, { script: [6, 6, 6, 6, 2, 2, 2, 2], playerCount: 2 });
	await page.goto("/");

	// Turn 1 — P1 lands on an unheld Jupiter: a Buy prompt appears, Resolve takes
	// it up, and the tile paints the deed (owner only — Jupiter is still bare).
	await action(page, "roll").click();
	await expect(page.getByTestId("offer-panel")).toContainText("Jupiter is in open orbit");
	await expect(page.getByTestId("action-deck")).toContainText("Pass");
	await action(page, "resolve").click();
	await expect(feed(page)).toContainText("Bought Jupiter for 120 CR.");
	await expect(page.getByTestId("offer-panel")).toHaveCount(0);
	await expect(page.locator('[data-tile="12"]')).toHaveAttribute("data-owner", "P1");
	await expect(page.locator('[data-tile="12"]')).toHaveAttribute("data-deed", "P1");
	await expect(page.locator('[data-crew="P1"]')).toHaveAttribute("aria-label", /1,080 CR/);
	await action(page, "end-turn").click();

	// Turn 2 — P2 lands on Jupiter and the rent bills itself, no prompt: Jupiter
	// is held without its pair, so the bare 10 CR rent is charged as-is (a full
	// pair would double it before rounding).
	await action(page, "roll").click();
	await expect(feed(page)).toContainText("Paid 10 CR for rent on Jupiter to P1.");
	await expect(page.locator('[data-action="resolve"]')).toHaveCount(0);
	await expect(page.locator('[data-crew="P2"]')).toHaveAttribute("aria-label", /1,190 CR/);
	await expect(page.locator('[data-crew="P1"]')).toHaveAttribute("aria-label", /1,090 CR/);
	await action(page, "end-turn").click();

	// Turn 3 — P1 flies 4 spaces (past an empty Europa and the Event Horizon)
	// and lands on Titan, which is offered to P1 too.
	await action(page, "roll").click();
	await expect(feed(page)).toContainText("Flew 4 spaces to Titan.");
	await action(page, "resolve").click();
	await expect(feed(page)).toContainText("Bought Titan for 140 CR.");
	await expect(page.locator('[data-tile="16"]')).toHaveAttribute("data-owner", "P1");
	await action(page, "end-turn").click();

	// Turn 4 — P2 flies 12 → 16 and lands on Titan. P1 holds the whole colour
	// pair, so the landing pays the doubled rent: 2 × 12 CR = 24 CR, charged as
	// 20 CR — the pair multiplier is applied before the nearest-10 CR rounding.
	await action(page, "roll").click();
	await expect(feed(page)).toContainText("Paid 20 CR for rent on Titan to P1.");
	await expect(page.locator('[data-crew="P2"]')).toHaveAttribute("aria-label", /1,170 CR/);
	await expect(page.locator('[data-crew="P1"]')).toHaveAttribute("aria-label", /970 CR/);
	await expect(action(page, "end-turn")).toBeEnabled();

	expect(errors).toEqual([]);
});

test("an offer nobody answers dies with the turn — the planet stays in open orbit", async ({
	page,
}) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	await withSession(page, { script: [6, 6, 6, 6, 2, 2, 2, 2], playerCount: 2 });
	await page.goto("/");

	// Four whole turns, answering nothing: Jupiter is offered twice (once to each
	// crew) and both offers die at the hand-over; the same is true of Titan.
	for (let turn = 0; turn < 4; turn += 1) {
		await flyOn(page); // roll, then hand the die over without answering
	}

	await expect(feed(page)).toContainText("Flew"); // nobody stalled mid-flight
	await expect(feed(page)).not.toContainText("for rent on"); // an empty rock bills nobody
	await expect(feed(page)).not.toContainText("Bought");
	for (const tile of ["12", "16"]) {
		await expect(page.locator(`[data-tile="${tile}"]`)).not.toHaveAttribute("data-owner");
	}

	expect(errors).toEqual([]);
});

test("the same seed replays the same match, twice over", async ({ page }) => {
	const errors: string[] = [];
	watchErrors(page, errors);

	await withSession(page, { seed: 1337, playerCount: 2 });
	await page.goto("/");

	for (let turn = 0; turn < 8; turn += 1) await flyOn(page);
	const firstRun = await feed(page).textContent();
	expect(firstRun).not.toBeNull();
	expect(firstRun?.length).toBeGreaterThan(0);

	await withSession(page, { seed: 1337, playerCount: 2 });
	await page.goto("/");

	for (let turn = 0; turn < 8; turn += 1) await flyOn(page);

	expect(await feed(page).textContent()).toEqual(firstRun);
	expect(errors).toEqual([]);
});
