import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 6 E2E: autonomous AI opponents (docs/7-milestone-ai-opponents.md
 * §39) — per-seat HUMAN / AI PILOT setup, an AI pilot taking real turns
 * through the same store pipeline (buy decisions, Black Hole escape, card
 * draws), the AI DECIDING spectator state, handoff suppression toward AI
 * seats, the persisted AI SPEED toggle, and an all-AI loop-integrity check.
 * Runs at desktop (1440×900) and mobile (390×844) via the project matrix.
 *
 * Determinism note: `seedRolls` REPLACES the dice queue, and startGame
 * clears it — so seeds are issued immediately after the LAUNCH click, well
 * inside the AI's 500ms pre-roll beat (docs/DESIGN-BRIEF.md §5).
 */

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function seamState(page: Page) {
	return page.evaluate(() => window.__xspace?.getState() ?? null);
}

/** Poll the seam until `predicate` holds (no blind sleeps). */
async function pollState(
	page: Page,
	predicate: (state: NonNullable<Awaited<ReturnType<typeof seamState>>>) => boolean,
	timeout = 20_000,
) {
	await expect
		.poll(
			async () => {
				const state = await seamState(page);
				return state !== null && predicate(state);
			},
			{ timeout, message: "seam state predicate" },
		)
		.toBe(true);
}

test.describe("Space Monopoly — AI opponents (M6)", () => {
	test("seat setup: HUMAN / AI PILOT control + strategy profiles reach the engine", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();

		const firstSeat = page.locator(".seat-card").nth(0);
		// Default: HUMAN active, no profile row yet.
		await expect(firstSeat.locator('[data-action="seat-human"]')).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await expect(firstSeat.locator('[data-action="seat-profile"]')).toHaveCount(0);

		// Switch seat 1 to AI: the profile picker appears, CONSERVATIVE by
		// default; AGGRESSIVE is selectable.
		await firstSeat.locator('[data-action="seat-ai"]').click();
		await expect(firstSeat.locator('[data-profile="conservative"]')).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await firstSeat.locator('[data-profile="aggressive"]').click();
		await expect(firstSeat.locator('[data-profile="aggressive"]')).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		// Switching back to Human clears the profile row.
		await firstSeat.locator('[data-action="seat-human"]').click();
		await expect(firstSeat.locator('[data-action="seat-profile"]')).toHaveCount(0);

		// Launch seat 1 as an aggressive AI, seat 2 stays human.
		await firstSeat.locator('[data-action="seat-ai"]').click();
		await firstSeat.locator('[data-profile="aggressive"]').click();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const state = await seamState(page);
		expect(state?.players[0]?.controller).toBe("ai");
		expect(state?.players[0]?.aiProfile).toBe("aggressive");
		expect(state?.players[1]?.controller).toBe("human");
		expect(state?.players[1]?.aiProfile).toBeNull();
		// The deck shows the spectator readout immediately (AI holds command).
		await expect(page.locator('[data-action="ai-turn"]')).toBeVisible();
		await expect(page.locator('[data-ai-pilot="1"]')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("AI pilot takes a real turn: buy decision under the AI DECIDING state", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.locator(".seat-card").nth(0).locator('[data-action="seat-ai"]').click();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		// Seed inside the AI's pre-roll beat: 1+2 → sector 03 (unclaimed
		// Andromeda gate) opens the BUY prompt for the AI pilot.
		await page.evaluate(() => {
			window.__xspace?.seedRolls([[1, 2]]);
		});

		// The buy dialog opens for the AI with the spectator chip; body
		// actions are pointer-locked (the store guard is the hard lock).
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible({ timeout: 10_000 });
		await expect(page.locator('[data-ai-chip="1"]')).toBeVisible();
		await expect(page.locator('[data-action="buy"]')).toHaveCSS("pointer-events", "none");

		// The conservative profile buys (1500 CR ≥ 200 price + 240 reserve),
		// then ends its turn — command passes to the human seat.
		await pollState(page, (s) => s.ownership[3]?.ownerId === 0);
		await pollState(page, (s) => s.currentPlayerIndex === 1 && s.phase === "rolling");
		expect(errors).toEqual([]);
	});

	test("AI resolves a card draw autonomously", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.locator(".seat-card").nth(0).locator('[data-action="seat-ai"]').click();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		// 2+2 → sector 04 (card tile) opens the draw dialog for the AI.
		await page.evaluate(() => {
			window.__xspace?.seedRolls([[2, 2]]);
		});

		await expect(page.locator('[data-dialog="card"]')).toBeVisible({ timeout: 10_000 });
		await expect(page.locator('[data-ai-chip="1"]')).toBeVisible();

		// The controller commits the effect after the flip beat; the turn
		// then completes and passes to the human seat — whatever the card did.
		await pollState(page, (s) => s.currentPlayerIndex === 1 && s.phase === "rolling");
		expect(errors).toEqual([]);
	});

	test("handoff veil is suppressed toward AI seats; human → AI → human chains", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.locator(".seat-card").nth(1).locator('[data-action="seat-ai"]').click();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();

		// Human turn: seeded 1+2 → sector 03 buy prompt (human mode: no chip).
		await page.evaluate(() => {
			window.__xspace?.seedRolls([[1, 2]]);
		});
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect(page.locator('[data-dialog="buy"]')).toBeVisible({ timeout: 10_000 });
		await expect(page.locator('[data-ai-chip="1"]')).toHaveCount(0);
		await page.locator('[data-action="pass"]').click();
		await expect(page.locator('[data-dialog="buy"]')).toHaveCount(0);

		// M7: PASS on unclaimed Andromeda opens an orbital auction. P0 drops,
		// leaving the conservative AI as the final seat standing — its value
		// ceiling (200 × 0.85 = 170 CR) clears the 20 CR opening, so it claims.
		const auction = page.locator('[data-dialog="auction"]');
		await expect(auction).toBeVisible();
		await page.getByRole("button", { name: /^DROP OUT$/ }).click();
		await pollState(page, (s) => s.ownership[3]?.ownerId === 1 && s.phase === "rolling");

		// END TURN → command transfers to the AI seat: NO handoff banner
		// (AI pilots need no veil), and the deck flips to the AI readout.
		await page.getByRole("button", { name: /END TURN/i }).click();
		await expect(page.locator("[data-handoff]")).toHaveCount(0);
		await expect(page.locator('[data-action="ai-turn"]')).toBeVisible({ timeout: 5_000 });

		// The AI plays its whole turn autonomously; control returns to the
		// human seat WITH the handoff banner (human incoming).
		await pollState(page, (s) => s.currentPlayerIndex === 0 && s.phase === "rolling");
		await expect(page.locator("[data-handoff]")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("all-AI match: the loop chains turns with zero handoffs; NEW GAME cancels cleanly", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.locator(".seat-card").nth(0).locator('[data-action="seat-ai"]').click();
		await page.locator(".seat-card").nth(1).locator('[data-action="seat-ai"]').click();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-action="ai-turn"]')).toBeVisible();

		// Both AI pilots take real turns without any human input, and no
		// handoff veil ever appears between AI seats.
		await pollState(page, (s) => (s.players[0]?.pos ?? 0) > 0);
		await pollState(page, (s) => (s.players[1]?.pos ?? 0) > 0);
		await expect(page.locator("[data-handoff]")).toHaveCount(0);

		// NEW GAME mid-match cancels the loop cleanly (no stray timers, no
		// errors) and returns to the briefing screen.
		await page.locator('[data-action="new-game"]').click();
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await expect(page.locator('[data-action="ai-turn"]')).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("AI SPEED toggle flips pacing and persists across reload", async ({ page }) => {
		const errors = trackErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();

		const toggle = page.locator('[data-action="toggle-ai-speed"]');
		await expect(toggle).toHaveAttribute("data-speed", "normal");
		await expect(toggle).toHaveAttribute("aria-pressed", "false");
		await toggle.click();
		await expect(toggle).toHaveAttribute("data-speed", "fast");
		await expect(toggle).toHaveAttribute("aria-pressed", "true");
		// The visible label is contained in the accessible name (axe rule).
		await expect(toggle).toHaveAttribute("aria-label", /AI SPEED/);

		// The preference survives a reload (view pref, never game state).
		await page.reload();
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();
		await expect(toggle).toHaveAttribute("data-speed", "fast");
		await expect(toggle).toHaveAttribute("aria-pressed", "true");
		expect(errors).toEqual([]);
	});
});
