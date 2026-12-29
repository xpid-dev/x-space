import { expect, test } from "@playwright/test";
import {
	aiDiagnostics,
	aiSpeed,
	boot,
	queueDice,
	type SeamState,
	seamState,
	setAiProfile,
	setSeatController,
	startMatch,
	takeTurn,
	trackErrors,
} from "./helpers";

/**
 * Milestone 6 AI Pilots E2E (docs/7-milestone-ai-opponents.md §5): setup
 * screen Human/AI seat controls, autonomous AI turns with human-control
 * lock, the persisted AI-speed toggle, lossless v1 → v2 save migration on
 * resume, and an all-AI spectator match that reaches elimination. Runs at
 * desktop AND mobile viewports; zero console/page errors everywhere.
 *
 * No wall-clock waits: every AI step is awaited through the typed seam
 * (state-based waitForFunction / auto-retrying assertions).
 */

test.describe("AI pilots", () => {
	test("setup exposes per-seat Human/AI controls and profile picks", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);

		// Defaults: every seat is Human, no profile picker yet.
		await expect(page.getByTestId("setup-seat-human-1")).toHaveAttribute("aria-checked", "true");
		await expect(page.getByTestId("setup-seat-human-2")).toHaveAttribute("aria-checked", "true");
		await expect(page.getByTestId("setup-profile-conservative-2")).toHaveCount(0);

		// Flip seat 2 to AI Pilot: the strategy picker appears (Conservative default).
		await setSeatController(page, 2, "ai");
		await expect(page.getByTestId("setup-profile-conservative-2")).toHaveAttribute(
			"aria-checked",
			"true",
		);
		await setAiProfile(page, 2, "aggressive");
		await expect(page.getByTestId("setup-profile-aggressive-2")).toHaveAttribute(
			"aria-checked",
			"true",
		);
		// Back to Human hides the picker again.
		await setSeatController(page, 2, "human");
		await expect(page.getByTestId("setup-profile-aggressive-2")).toHaveCount(0);

		// Four seats → four controller toggles.
		await page.getByRole("radio", { name: "4", exact: true }).click();
		await expect(page.getByTestId("setup-seat-ai-4")).toBeVisible();

		await setSeatController(page, 2, "ai");
		await setAiProfile(page, 2, "aggressive");
		await startMatch(page, 4);
		const state = await seamState(page);
		expect(state?.players[0].controller).toBe("human");
		expect(state?.players[1]).toMatchObject({ controller: "ai", aiProfile: "aggressive" });
		expect(state?.players[2].controller).toBe("human");
		expect(errors).toEqual([]);
	});

	test("an AI turn runs autonomously with human controls locked", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await setSeatController(page, 2, "ai"); // Conservative: buys Andromeda at 1500 cr.
		await startMatch(page, 2);

		// Human turn first (p1 rolls 1+1 → Venus → Pass → the Orbital Auction
		// takes Venus at the 10 cr floor → End Turn).
		await queueDice(page, [[1, 1]]);
		await takeTurn(page);

		// Queue the AI's dice: p2 rolls 1+2 → Andromeda (3) → conservative buys.
		await queueDice(page, [[1, 2]]);
		// The AI turn engages: spectator indicator up, human Roll control locked.
		await expect(page.getByTestId("ai-acting")).toBeVisible();
		await expect(page.getByRole("button", { name: "Roll Dice" })).toHaveCount(0);

		// Fast pacing keeps the spectator turn brisk (persisted toggle).
		await page.getByTestId("ai-speed-toggle").click();
		expect(await aiSpeed(page)).toBe("fast");

		// Wait for the AI turn to hand back to the human seat (state-based).
		await page.waitForFunction(
			() => {
				const w = window as unknown as {
					__xspace?: { getState(): SeamState | null };
				};
				return w.__xspace?.getState()?.currentPlayerIndex === 0;
			},
			undefined,
			{ timeout: 15_000 },
		);

		const state = await seamState(page);
		expect(state?.ownership["3"]?.ownerId).toBe("p2"); // Andromeda bought
		expect(state?.ownership["2"]?.ownerId).toBe("p2"); // Venus won at the auction
		expect(state?.players[1].credits).toBe(1290); // 1500 − 10 (auction) − 200
		expect(state?.currentPlayerIndex).toBe(0);
		// Controls are human again: Roll visible, driver disengaged.
		await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();
		const diag = await aiDiagnostics(page);
		expect(diag?.busy).toBe(false);
		expect(diag?.seatId).toBeNull();
		expect(errors).toEqual([]);
	});

	test("the AI-speed toggle persists in the shared prefs record", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await setSeatController(page, 2, "ai");
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]);
		await takeTurn(page);

		expect(await aiSpeed(page)).toBe("normal");
		await page.getByTestId("ai-speed-toggle").click();
		expect(await aiSpeed(page)).toBe("fast");
		await page.getByTestId("ai-speed-toggle").click();
		expect(await aiSpeed(page)).toBe("normal");

		// Mute + AI speed share ONE prefs record: both must survive a reload.
		await page.locator("[data-testid='mute-toggle']").click();
		await page.getByTestId("ai-speed-toggle").click(); // → fast
		await page.reload();
		await page.locator("[data-testid='resume-game']").click();
		await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();
		expect(await aiSpeed(page)).toBe("fast");
		await expect(page.locator("[data-testid='mute-toggle']")).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		const prefs = await page.evaluate(() => localStorage.getItem("xspace-prefs"));
		expect(prefs).toContain('"aiSpeed":"fast"');
		expect(prefs).toContain('"muted":true');
		expect(errors).toEqual([]);
	});

	test("a legacy v1 save migrates on resume: seats resume Human, written back as v3", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);
		await startMatch(page, 2);
		await queueDice(page, [[1, 1]]);
		await takeTurn(page);
		const before = await seamState(page);
		expect(before).not.toBeNull();

		// Downgrade the stored envelope to the legacy v1 shape: schema 1, seat
		// controller/aiProfile fields stripped, and the M7 trade/auction slots
		// removed (exactly what M5 wrote).
		await page.evaluate(() => {
			const raw = localStorage.getItem("xspace-save");
			if (!raw) return;
			const envelope = JSON.parse(raw) as {
				schema: number;
				trade: unknown;
				state: { players: Record<string, unknown>[]; auction: unknown };
			};
			envelope.schema = 1;
			delete envelope.trade;
			delete envelope.state.auction;
			envelope.state.players = envelope.state.players.map((player) => {
				const rest: Record<string, unknown> = { ...player };
				delete rest.controller;
				delete rest.aiProfile;
				return rest;
			});
			localStorage.setItem("xspace-save", JSON.stringify(envelope));
		});

		await page.reload();
		// The migrated match is offered for resume (v1 is no longer "incompatible").
		await expect(page.locator("[data-testid='resume-offer']")).toBeVisible();
		await page.locator("[data-testid='resume-game']").click();
		await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();

		const after = await seamState(page);
		expect(after?.players.map((p) => [p.controller, p.aiProfile])).toEqual([
			["human", "conservative"],
			["human", "conservative"],
		]);
		// Lossless: positions/credits/ownership pass through verbatim.
		expect(after?.players.map((p) => p.pos)).toEqual(before?.players.map((p) => p.pos));
		expect(after?.players.map((p) => p.credits)).toEqual(before?.players.map((p) => p.credits));
		expect(after?.ownership).toEqual(before?.ownership);

		// Write-back: the resumed match is persisted as v3 immediately (the
		// v1 → v2 → v3 chain injected the trade/auction slots on the way).
		const stored = await page.evaluate(() => localStorage.getItem("xspace-save"));
		const parsed = JSON.parse(stored ?? "{}") as {
			schema: number;
			trade: unknown;
			state: { players: { controller?: string }[]; auction: unknown };
		};
		expect(parsed.schema).toBe(3);
		expect(parsed.trade).toBeNull();
		expect(parsed.state.auction).toBeNull();
		expect(parsed.state.players[0].controller).toBe("human");
		expect(errors).toEqual([]);
	});

	test("an all-AI spectator match reaches elimination with no leaks", async ({ page }) => {
		const errors = trackErrors(page);
		// Reduced motion → 0 ms AI steps: the whole match runs at browser speed.
		await page.emulateMedia({ reducedMotion: "reduce" });
		await boot(page);
		await setSeatController(page, 1, "ai");
		await setSeatController(page, 2, "ai");
		await setAiProfile(page, 2, "aggressive");
		// Manual start: the shared startMatch helper asserts the Roll button,
		// which is (correctly) locked while an AI seat drives the turn.
		await page.getByRole("radio", { name: "2", exact: true }).click();
		await page.getByRole("button", { name: "Start Match" }).click();
		await expect(page.getByTestId("ai-acting")).toBeVisible();

		await page.waitForFunction(
			() => {
				const w = window as unknown as { __xspace?: { getState(): SeamState | null } };
				const state = w.__xspace?.getState() ?? null;
				return state !== null && state.winnerId !== null;
			},
			undefined,
			{ timeout: 25_000 },
		);

		const state = await seamState(page);
		expect(state?.winnerId).not.toBeNull();
		expect(state?.endReason).toBe("elimination");
		expect(state?.players.filter((p) => !p.bankrupt)).toHaveLength(1);
		// The driver disengages cleanly once the match is over.
		const diag = await aiDiagnostics(page);
		expect(diag?.busy).toBe(false);
		expect(diag?.pending).toBe(false);
		expect(diag?.seatId).toBeNull();
		expect(errors).toEqual([]);
	});
});
