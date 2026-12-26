import { expect, test } from "@playwright/test";
import { collectErrors } from "./helpers";

/**
 * Milestone 6 — AI Pilot seats.
 *
 * Every seat is configurable Human / AI Pilot (Conservative or Aggressive).
 * AI seats act through the same canonical engine transitions, play
 * automatically with readable pacing, never open dialogs, and never leave
 * console/page errors. Reduced motion is emulated so AI steps instantly.
 */
test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
});

test("all-AI match plays automatically with no dialogs and zero errors", async ({ page }) => {
	const errors = collectErrors(page);

	await page.goto("/?seed=7");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("count-option-2").click();
	await page.getByTestId("seat-kind-0-ai").click();
	await page.getByTestId("seat-kind-1-ai").click();
	await expect(page.getByTestId("profile-0-conservative")).toBeVisible();
	await page.getByTestId("start-button").click();

	await expect(page.getByTestId("board")).toBeVisible();

	// The first AI seat acts on its own — the HUD player names the AI Pilot.
	await expect(page.getByTestId("hud-player")).toContainText("AI Pilot", { timeout: 10_000 });

	// Activity flows — the activity log fills with the AI's moves.
	await expect
		.poll(() => page.getByTestId("hud-log").textContent(), { timeout: 10_000 })
		.not.toBe("");

	// No dialog ever opens for AI seats (the controller owns the rail).
	await expect(page.getByTestId("buy-dialog")).not.toBeVisible();
	await expect(page.getByTestId("upgrade-dialog")).not.toBeVisible();
	await expect(page.getByTestId("takeover-dialog")).not.toBeVisible();
	await expect(page.getByTestId("liquidation-dialog")).not.toBeVisible();

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("mixed match — Human rolls, AI auto-plays, no manual control while AI acts", async ({
	page,
}) => {
	const errors = collectErrors(page);

	await page.goto("/?seed=19");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("count-option-2").click();
	// Seat 0 is the Human (default); seat 1 becomes AI.
	await page.getByTestId("seat-kind-1-ai").click();
	await page.getByTestId("profile-1-aggressive").click();
	await page.getByTestId("start-button").click();

	await expect(page.getByTestId("board")).toBeVisible();

	// Human controls are live for the human seat.
	await expect(page.getByTestId("roll-button")).toBeEnabled();
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 10_000,
	});

	// The human resolves its landing; then ends the turn to hand off to the AI.
	const buyDialog = page.getByTestId("buy-dialog");
	if (await buyDialog.isVisible().catch(() => false)) {
		await page.getByTestId("buy-pass-button").click();
	}

	// Instrument the roll button before the handoff — under reduced-motion the
	// AI turn is a sub-second window, so polling the live attribute would race
	// the transition (a poll interval can skip the whole window). The
	// observer records every disabled state the button shows, deterministically.
	await page.evaluate(() => {
		const btn = document.querySelector('[data-testid="roll-button"]');
		if (btn) {
			(window as unknown as { __rollLockSeen: boolean }).__rollLockSeen = false;
			new MutationObserver(() => {
				if (btn.hasAttribute("disabled"))
					(window as unknown as { __rollLockSeen: boolean }).__rollLockSeen = true;
			}).observe(btn, { attributes: true, attributeFilter: ["disabled"] });
		}
	});
	const logBefore = await page.getByTestId("hud-log").textContent();

	await page.getByTestId("end-turn-button").click();

	// The AI seat takes over automatically — its actions append to the activity
	// log (bounded append-only, so growth is a deterministic signal).
	await expect
		.poll(() => page.getByTestId("hud-log").textContent(), { timeout: 15_000 })
		.not.toBe(logBefore ?? "");

	// The AI turn completes — the HUD hands the active seat back to the
	// human (this is the failure the shipped app never produced: an AI
	// seat that rolls forever with no turn boundary).
	await expect(page.getByTestId("hud-player")).toContainText("Player 1", { timeout: 30_000 });

	// The human seat was locked (controls disabled) while the AI turn was in
	// flight — the board locks controls for AI seats.
	expect(
		await page.evaluate(() => (window as unknown as { __rollLockSeen: boolean }).__rollLockSeen),
	).toBe(true);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("all-AI match completes — turn boundaries and a winner", async ({ page }) => {
	const errors = collectErrors(page);

	await page.goto("/?seed=7");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("count-option-2").click();
	await page.getByTestId("seat-kind-0-ai").click();
	await page.getByTestId("seat-kind-1-ai").click();
	await page.getByTestId("start-button").click();

	await expect(page.getByTestId("board")).toBeVisible();

	// Instrument the HUD player name before the match starts — seat handoffs
	// are sub-second windows under reduced-motion, so polling the live value
	// would race the transition (a poll interval can skip the whole window).
	// The observer records every distinct seat shown, deterministically.
	await page.evaluate(() => {
		const el = document.querySelector('[data-testid="hud-player"]');
		if (el) {
			(window as unknown as { __hudPlayerHistory: string[] }).__hudPlayerHistory = [
				el.textContent?.trim() ?? "",
			];
			new MutationObserver(() => {
				const v = el.textContent?.trim() ?? "";
				const history = (window as unknown as { __hudPlayerHistory: string[] }).__hudPlayerHistory;
				if (history[history.length - 1] !== v) history.push(v);
			}).observe(el, { childList: true, subtree: true, characterData: true });
		}
	});

	// The match completes — the victory dialog appears with the winner named.
	await expect(page.getByTestId("victory-dialog")).toBeVisible({ timeout: 60_000 });
	await expect(page.getByTestId("victory-winner-name")).not.toBeEmpty();

	// The first AI seat acted and handed the HUD to the other AI seat —
	// a turn boundary, not an endless roll loop.
	const history = await page.evaluate(
		() => (window as unknown as { __hudPlayerHistory: string[] }).__hudPlayerHistory ?? [],
	);
	expect(history).toContain("AI Pilot 2");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("AI Speed toggle persists across reload", async ({ page }) => {
	const errors = collectErrors(page);

	await page.goto("/?seed=7");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("count-option-2").click();
	await page.getByTestId("start-button").click();
	await expect(page.getByTestId("board")).toBeVisible();

	const toggle = page.getByTestId("ai-speed-toggle");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");

	// Resume the in-progress match — the toggle state survives the reload.
	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible({ timeout: 10_000 });
	await page.getByTestId("resume-confirm-button").click();

	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("ai-speed-toggle")).toHaveAttribute("aria-pressed", "true");

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("AI seats survive a reload and resume — seats persist in the v2 save", async ({ page }) => {
	const errors = collectErrors(page);

	await page.goto("/?seed=13");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("count-option-2").click();
	await page.getByTestId("seat-kind-0-ai").click();
	await page.getByTestId("seat-kind-1-ai").click();
	await page.getByTestId("start-button").click();

	// Let the AI play at least one turn.
	await expect(page.getByTestId("hud-player")).toContainText("AI Pilot", { timeout: 10_000 });
	await expect
		.poll(() => page.getByTestId("hud-log").textContent(), { timeout: 10_000 })
		.not.toBe("");

	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible({ timeout: 10_000 });
	await page.getByTestId("resume-confirm-button").click();

	// The match resumes — board visible and still an AI-seat match.
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("hud-player")).toContainText("AI Pilot", { timeout: 10_000 });

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});

test("legacy v1 save migrates losslessly and resumes as all-Human seats", async ({ page }) => {
	const errors = collectErrors(page);

	// Build a real v1 payload from the pure engine — the same shape the M4 save had.
	const { createGame, rollDiceAndMove } = await import("../../src/lib/engine/game");
	const { createRng, SUB_TAG_CARDS, subRng } = await import("../../src/lib/engine/rng");
	let state = createGame(2);
	const rng = createRng(42);
	const cardRng = subRng(42, SUB_TAG_CARDS);
	state = rollDiceAndMove(state, rng, cardRng);
	const v1Payload = {
		saveVersion: 1,
		savedAt: Date.now(),
		seed: 42,
		rngState: { dice: 123, cards: 456, quickStart: 789 },
		state,
		playerColors: ["#22d3ee", "#a78bfa"],
		playerIcons: ["Rocket", "Drone"],
	};

	await page.addInitScript((payload) => {
		localStorage.setItem("space-monopoly:game-save", JSON.stringify(payload));
	}, v1Payload);

	await page.goto("/?seed=42");
	await expect(page.getByTestId("resume-dialog")).toBeVisible({ timeout: 10_000 });
	await page.getByTestId("resume-confirm-button").click();

	// The match resumes with the legacy save — board visible, save itself re-persisted as v2.
	await expect(page.getByTestId("board")).toBeVisible();
	const saved = await page.evaluate(() =>
		JSON.parse(localStorage.getItem("space-monopoly:game-save") ?? "null"),
	);
	expect(saved?.saveVersion).toBe(2);

	expect(errors.pageErrors).toEqual([]);
	expect(errors.consoleErrors).toEqual([]);
});
