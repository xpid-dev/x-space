import { expect, type Page, test } from "@playwright/test";
import { settleAuction, trackErrors } from "./helpers";

/**
 * Milestone 6 E2E — AI Pilot seats: setup configuration, real AI turns with
 * no human input, locked dialogs during AI turns, the persisted AI speed
 * toggle, and All-AI spectator matches. Runs at desktop (1440×900) and
 * mobile (390×844) via the shared projects.
 *
 * Determinism seams: `?dice=d1,d2,…` forces exact die faces (consumed two
 * per roll, in turn order). The engine settles synchronously; every assertion
 * is a web-first check of settled state — no sleeps.
 */

const AI_SPEED_KEY = "x-space/ai-speed/v1";

/** Launches a 2-player match with seat `seat` flipped to an AI Pilot. */
async function launchWithAiSeat(
	page: Page,
	seat: number,
	profile: "conservative" | "aggressive" = "conservative",
): Promise<void> {
	await page.getByTestId("count-2").click();
	await page.getByTestId(`seat-ai-${seat}`).click();
	await page.getByTestId(`profile-${seat}-${profile}`).click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("an AI seat takes a real turn with zero human input", async ({ page }) => {
	const errors = trackErrors(page);
	// Human rolls 2+3 → Mars (unclaimed) → Pass → End Turn.
	// AI (seat 1) rolls 4+5 → Ceres (unclaimed, 140 CR) → Conservative buys.
	await page.goto("/?dice=2,3,4,5");
	await launchWithAiSeat(page, 1);

	// Human turn: the roll button is live.
	await expect(page.getByTestId("roll")).toBeEnabled();
	await page.getByTestId("roll").click();
	const buyOpen = page.locator('[data-testid="buy-dialog"][data-state="open"]');
	await expect(buyOpen).toBeVisible();
	await page.getByTestId("pass").click();
	await expect(buyOpen).toHaveCount(0);
	// Milestone 7: the pass opened an Orbital Auction — the AI (first bidder)
	// bids 10 CR, then the human drops out, so the AI wins Mars at 10.
	await settleAuction(page);
	await page.getByTestId("end-turn").click();

	// The AI's turn announces itself and locks the human controls.
	await expect(page.getByTestId("ai-indicator")).toBeVisible({ timeout: 15_000 });
	await expect(page.getByTestId("roll")).toBeDisabled();

	// The AI buys Vesta (idx 9, 160 CR) on its own — the activity log narrates it.
	await expect(page.getByTestId("activity-log")).toContainText(/Player 2 claims Vesta/i, {
		timeout: 15_000,
	});

	// Control returns to the human seat.
	await expect(page.getByTestId("roll")).toBeEnabled({ timeout: 15_000 });
	await expect(page.getByTestId("ai-indicator")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("AI decision dialogs are locked while the AI Pilot decides", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3,4,5");
	await launchWithAiSeat(page, 1);

	await page.getByTestId("roll").click();
	await expect(page.locator('[data-testid="buy-dialog"][data-state="open"]')).toBeVisible();
	await page.getByTestId("pass").click();
	// Milestone 7: the pass opens an auction — settle it (AI bids, human drops).
	await settleAuction(page);
	await page.getByTestId("end-turn").click();

	// The AI's Buy dialog opens as a spectator view: the note shows and the
	// buttons are disabled — a human click cannot resolve the AI's decision.
	const aiBuy = page.locator('[data-testid="buy-dialog"][data-state="open"]');
	await expect(aiBuy).toBeVisible({ timeout: 15_000 });
	await expect(aiBuy.getByTestId("dialog-ai-note")).toBeVisible();
	await expect(aiBuy.getByTestId("buy")).toBeDisabled();
	await expect(aiBuy.getByTestId("pass")).toBeDisabled();

	// The AI resolves its own decision; the dialog exits on its own.
	await expect(aiBuy).toHaveCount(0, { timeout: 15_000 });
	await expect(page.getByTestId("roll")).toBeEnabled({ timeout: 15_000 });
	expect(errors).toEqual([]);
});

test("the AI speed toggle persists across reloads", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await launchWithAiSeat(page, 1, "aggressive");

	// The gauge appears only because an AI seat is in the match.
	const speed = page.getByTestId("ai-speed");
	await expect(speed).toBeVisible();
	await expect(speed).toHaveAttribute("aria-pressed", "false");
	await speed.click();
	await expect(speed).toHaveAttribute("aria-pressed", "true");

	const stored = await page.evaluate((key) => localStorage.getItem(key), AI_SPEED_KEY);
	expect(stored).toBe("fast");

	// Reload → resume: the preference survives (it lives beside the save).
	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("ai-speed")).toHaveAttribute("aria-pressed", "true");
	expect(errors).toEqual([]);
});

test("reduced motion locks the AI speed to instant stepping", async ({ page }) => {
	const errors = trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await launchWithAiSeat(page, 1);
	// The toggle explains why it is locked rather than silently doing nothing.
	await expect(page.getByTestId("ai-speed")).toBeDisabled();
	await expect(page.getByTestId("ai-speed")).toHaveAttribute("aria-label", /reduced motion/i);
	expect(errors).toEqual([]);
});

test("an All-AI spectator match progresses without input", async ({ page }) => {
	const errors = trackErrors(page);
	// Instant stepping keeps the spectator loop fast under reduced motion.
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await page.getByTestId("count-2").click();
	await page.getByTestId("seat-ai-0").click();
	await page.getByTestId("seat-ai-1").click();
	// Both seats AI → the spectator hint appears before launch.
	await expect(page.getByTestId("spectate-hint")).toBeVisible();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Rounds advance with nobody touching the board.
	await expect(page.getByTestId("round")).not.toHaveText("Round 1", { timeout: 20_000 });
	// Both AI pilots have rolled.
	await expect(page.getByTestId("activity-log")).toContainText(/Player 1 rolls/, {
		timeout: 20_000,
	});
	await expect(page.getByTestId("activity-log")).toContainText(/Player 2 rolls/, {
		timeout: 20_000,
	});
	expect(errors).toEqual([]);
});

test("setup seat controls are reachable and style the AI seats", async ({ page }) => {
	const errors = trackErrors(page);
	// Dice seam: seat 0 rolls 2+3 → Mars (unclaimed) → deterministic Pass.
	// Rivals start broke so the pass-on-Mars auction cancels (fewer than two
	// solvent bidders) — this test is about seat controls, not auctions.
	await page.goto(
		`/?dice=2,3&setup=${encodeURIComponent(JSON.stringify({ credits: [1500, 5, 5] }))}`,
	);
	await page.getByTestId("count-3").click();

	// Profile chips appear only while a seat flies an AI.
	await expect(page.getByTestId("profile-0-conservative")).toHaveCount(0);
	await page.getByTestId("seat-ai-0").click();
	await expect(page.getByTestId("profile-0-conservative")).toBeVisible();
	await expect(page.getByTestId("profile-0-aggressive")).toBeVisible();
	await page.getByTestId("profile-0-aggressive").click();
	await expect(page.getByTestId("profile-0-aggressive")).toHaveAttribute("aria-pressed", "true");
	// Switching back to Human hides the chips again.
	await page.getByTestId("seat-human-0").click();
	await expect(page.getByTestId("profile-0-conservative")).toHaveCount(0);

	// All-AI crew → spectator hint; mixed crew → no hint.
	await page.getByTestId("seat-ai-0").click();
	await page.getByTestId("seat-ai-1").click();
	await page.getByTestId("seat-ai-2").click();
	await expect(page.getByTestId("spectate-hint")).toBeVisible();
	await page.getByTestId("seat-human-2").click();
	await expect(page.getByTestId("spectate-hint")).toHaveCount(0);
	// Back to a mixed crew with seat 0 Human: the human moves first.
	await page.getByTestId("seat-human-0").click();

	// The mixed match launches with the configured roster.
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("ai-indicator")).toHaveCount(0); // seat 0 (human) moves first
	await page.getByTestId("roll").click();
	await expect(page.locator('[data-testid="buy-dialog"][data-state="open"]')).toBeVisible();
	await page.getByTestId("pass").click();
	await page.getByTestId("end-turn").click();
	// Seat 1 is the AI — it announces itself.
	await expect(page.getByTestId("ai-indicator")).toBeVisible({ timeout: 15_000 });
	expect(errors).toEqual([]);
});

/**
 * QA-1 (M6 round 1): the 'Aggressive' strategy chip overflowed its ship card
 * by ~55px at desktop (1440x900) and tablet (768x1024) — the 1fr 1fr chip
 * tracks forced the unbreakable 'CONSERVATIVE' word (~129px min-content) past
 * the ~190px card onto the neighbour. The chip grid is now container-driven
 * (stacked below a 290px card width, side-by-side above). This guard measures
 * every chip's edges against its .setup-player card at each defect viewport
 * and asserts zero overflow — non-vacuously: the chips must actually render.
 */
test("AI profile chips never overflow their ship card", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await page.getByTestId("count-4").click();
	// Flip the edge seats so chips render on the outermost cards too.
	await page.getByTestId("seat-ai-0").click();
	await page.getByTestId("seat-ai-3").click();

	for (const vp of [
		{ name: "desktop", width: 1440, height: 900 },
		{ name: "tablet", width: 768, height: 1024 },
		{ name: "mobile", width: 390, height: 844 },
	]) {
		await page.setViewportSize({ width: vp.width, height: vp.height });
		const report = await page.evaluate(() =>
			[...document.querySelectorAll(".setup-profiles")].map((row) => {
				const card = row.closest(".setup-player");
				const cardBox = card?.getBoundingClientRect();
				return [...row.querySelectorAll(".setup-profile")].map((chip) => {
					const b = chip.getBoundingClientRect();
					return {
						right: Math.round(b.right - (cardBox?.right ?? 0)),
						left: Math.round((cardBox?.left ?? 0) - b.left),
						width: Math.round(b.width),
					};
				});
			}),
		);
		expect(report.length, `${vp.name}: one chip row per AI seat`).toBe(2);
		for (const chips of report) {
			expect(chips).toHaveLength(2);
			for (const chip of chips) {
				expect(chip.width, `${vp.name}: chip has real area`).toBeGreaterThan(40);
				expect(chip.right, `${vp.name}: chip stays inside card`).toBeLessThanOrEqual(0);
				expect(chip.left, `${vp.name}: chip stays inside card`).toBeLessThanOrEqual(0);
			}
		}
	}
	expect(errors).toEqual([]);
});
