/**
 * Milestone 6 E2E: AI Opponents & Save Migration. Exercises the Setup screen
 * Human/AI seat configuration, a real AI turn driven by the view-layer turn
 * controller, the persisted AI Speed toggle, human control locking during AI
 * turns, mid-AI-turn reset (leak-free timers), and the lossless v1 → v2 save
 * migration — all against the built preview at both viewports (desktop and
 * mobile projects run every spec).
 */
import { expect, type Page, test } from "@playwright/test";
import { LEGACY_SAVE_KEY_V1, LEGACY_SAVE_KEY_V2, SAVE_KEY } from "../../src/lib/stores/save-keys";
import legacySave from "../fixtures/legacy-v1-save.json" with { type: "json" };
import {
	collectErrors,
	getAi,
	getState,
	injectDice,
	roll,
	waitForAiTurns,
	waitForAutosave,
} from "./support";

/** The committed legacy v1 fixture (a real mid-match M4/M5-era save). */
const LEGACY_V1_SAVE = JSON.stringify(legacySave);

/** Seeds the legacy v1 key (clearing the current + other legacy saves) then reloads. */
async function seedLegacySave(page: Page): Promise<void> {
	await page.goto("/");
	await page.evaluate(
		({ value, current, v2, v1 }) => {
			localStorage.removeItem(current);
			localStorage.removeItem(v2);
			localStorage.setItem(v1, value);
		},
		{ value: LEGACY_V1_SAVE, current: SAVE_KEY, v2: LEGACY_SAVE_KEY_V2, v1: LEGACY_SAVE_KEY_V1 },
	);
	await page.reload();
}

test.describe("AI seat configuration (Setup screen)", () => {
	test("a seat can be switched to an AI Pilot with a strategy profile", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		await expect(page.getByTestId("crew-2")).toBeVisible();

		// Seat 0 → AI Pilot, Aggressive profile; seat 1 stays Human.
		await page.getByTestId("seat-ai-0").click();
		await expect(page.getByTestId(`profile-select-0`)).toBeVisible();
		await page.getByTestId("profile-select-0").selectOption("aggressive");
		await expect(page.getByTestId("profile-tip-0")).toContainText("Buys almost anything");

		await page.getByTestId("crew-2").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// The seat metadata reaches the engine, and the HUD badges the AI pilot.
		const state = await getState(page);
		expect(state?.players[0].controller).toBe("ai");
		expect(state?.players[0].aiProfile).toBe("aggressive");
		expect(state?.players[1].controller).toBe("human");
		await expect(page.getByTestId("hud-ai-0")).toBeVisible();
		await expect(page.getByTestId("hud-ai-1")).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("an all-AI crew shows the spectator note and flies itself", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		await page.getByTestId("seat-ai-0").click();
		await page.getByTestId("seat-ai-1").click();
		// Both seats AI → the spectator note appears.
		await expect(page.getByTestId("spectator-note")).toBeVisible();

		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// Fast pace keeps the spectator match snappy; the AI drives both seats.
		await page.evaluate(() => window.__spaceMonopoly?.setAiSpeed("fast"));
		await waitForAiTurns(page, 2);
		const state = await getState(page);
		expect(state?.turnCount ?? 0).toBeGreaterThanOrEqual(2);
		expect(errors).toEqual([]);
	});
});

test.describe("AI turn controller (board)", () => {
	test("an AI seat takes a real turn and locks the human controls", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		// Seat 1 → AI Pilot so the human (seat 0) moves first.
		await page.getByTestId("seat-ai-1").click();
		await page.getByTestId("profile-select-1").selectOption("conservative");
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// Human turn: 1+2 = 3 pips → Andromeda (unowned galaxy) → claim it.
		// (M7: passing here would open an Orbital Auction; Buy keeps the turn
		// clean so the assertions below land on the AI's real turn.)
		await roll(page, 0, 1, 2, "3");
		await expect(page.getByTestId("buy-dialog")).toBeVisible();
		await page.getByTestId("buy-button").click();
		await page.getByTestId("end-turn-button").click();

		// The AI (seat 1) now owns the turn at the default Normal pace — the
		// human controls lock for the whole AI turn (first beat ≥1.1s out, so
		// the assertions below land well inside the window).
		await expect.poll(async () => (await getAi(page)).active, { timeout: 10_000 }).toBe(true);
		await expect(page.getByTestId("hud")).toHaveAttribute("data-ai-active", "true");
		await expect(page.getByTestId("roll-button")).toBeDisabled();
		await expect(page.getByTestId("ai-piloting-hint")).toBeVisible();

		// The AI rolls and hands the clock back — the match keeps moving.
		await waitForAiTurns(page, 2);
		const state = await getState(page);
		expect(state?.currentPlayerIndex).toBe(0);
		expect(errors).toEqual([]);
	});

	test("the AI Speed toggle is visible, flips, and persists across reload", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		await page.getByTestId("seat-ai-0").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// The toggle appears only in matches with an AI seat; default is Normal.
		await expect(page.getByTestId("ai-speed-toggle")).toBeVisible();
		await expect(page.getByTestId("ai-speed-toggle")).toHaveAttribute("data-speed", "normal");

		// Flip to Fast — persisted under its own key, never the match envelope.
		await page.getByTestId("ai-speed-toggle").click();
		await expect(page.getByTestId("ai-speed-toggle")).toHaveAttribute("data-speed", "fast");
		expect(await page.evaluate(() => localStorage.getItem("x-space.ai-speed.v1"))).toBe("fast");

		// Reload + resume: the preference survives (independent of the match save).
		await waitForAutosave(page);
		await page.reload();
		await page.getByTestId("resume-button").click();
		await expect(page.getByTestId("board")).toBeVisible();
		await expect(page.getByTestId("ai-speed-toggle")).toHaveAttribute("data-speed", "fast");
		expect((await getAi(page)).speed).toBe("fast");
		expect(errors).toEqual([]);
	});

	test("resetting to Setup mid-AI-turn cancels pending timers cleanly", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		await page.getByTestId("seat-ai-0").click();
		await page.getByTestId("seat-ai-1").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// Let an AI turn get in flight, then yank the rug out mid-beat.
		await page.evaluate(() => window.__spaceMonopoly?.setAiSpeed("normal"));
		await expect.poll(async () => (await getAi(page)).active, { timeout: 10_000 }).toBe(true);
		await page.evaluate(() => window.__spaceMonopoly?.resetToSetup());

		// Back at Setup with the AI lock released and no orphaned beat.
		await expect(page.getByTestId("launch-button")).toBeVisible();
		expect((await getAi(page)).active).toBe(false);

		// A fresh match launches and plays cleanly — nothing was left running.
		await page.getByTestId("crew-2").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();
		await injectDice(page, 3, 3);
		await roll(page, 0, 3, 3, "6");
		expect(errors).toEqual([]);
	});

	test("the M6 touch controls meet the 44px touch floor on coarse pointers", async ({ page }) => {
		const errors = collectErrors(page);
		// The mandated phone viewport (same floor as the M4/M5 header toggles).
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/");

		const coarse = await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches);
		test.skip(!coarse, "touch floor applies to coarse pointers only");

		// Setup screen: the AI strategy dropdown is a touch target too.
		await page.getByTestId("seat-ai-0").click();
		const selectBox = await page.getByTestId("profile-select-0").boundingBox();
		expect(selectBox, "profile-select should render with a box").not.toBeNull();
		const sb = selectBox ?? { width: 0, height: 0 };
		expect(sb.height, "profile select shorter than the 44px touch floor").toBeGreaterThanOrEqual(
			44,
		);

		// Board HUD: the AI Speed toggle joins the M4/M5 header toggles.
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();
		const box = await page.getByTestId("ai-speed-toggle").boundingBox();
		expect(box, "ai-speed-toggle should render with a box").not.toBeNull();
		const b = box ?? { width: 0, height: 0 };
		expect(b.width, "narrower than the 44px touch floor").toBeGreaterThanOrEqual(44);
		expect(b.height, "shorter than the 44px touch floor").toBeGreaterThanOrEqual(44);
		expect(errors).toEqual([]);
	});
});

test.describe("legacy v1 → v3 save migration (E2E)", () => {
	test("a legacy v1 save resumes losslessly with Human defaults", async ({ page }) => {
		const errors = collectErrors(page);
		await seedLegacySave(page);

		// The migrated save still offers Resume — nothing crashed or decayed.
		await expect(page.getByTestId("resume-prompt")).toBeVisible();
		await expect(page.getByTestId("resume-title")).toContainText("Nova");
		await page.getByTestId("resume-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// Lossless: credits, position, and the open Buy decision all survived.
		const state = await getState(page);
		expect(state?.players[0].credits).toBe(1240);
		expect(state?.players[0].position).toBe(6);
		expect(state?.players[1].credits).toBe(1500);
		expect(state?.owners).toEqual({ 1: 0, 2: 1 });
		// Legacy seats default to Human/Conservative (no AI metadata was lost).
		expect(state?.players[0].controller).toBe("human");
		expect(state?.players[0].aiProfile).toBe("conservative");
		// The Buy dialog that was open in the v1 save is still open.
		await expect(page.getByTestId("buy-dialog")).toBeVisible();

		// Normalized: the migrated save now lives under v3 and BOTH legacy keys
		// are gone (normalizeLegacy rewrites + prunes at boot).
		await waitForAutosave(page);
		const keys = await page.evaluate(
			({ current, v2, v1 }) => ({
				v3: localStorage.getItem(current) !== null,
				v2: localStorage.getItem(v2),
				v1: localStorage.getItem(v1),
			}),
			{ current: SAVE_KEY, v2: LEGACY_SAVE_KEY_V2, v1: LEGACY_SAVE_KEY_V1 },
		);
		expect(keys.v3).toBe(true);
		expect(keys.v2).toBeNull();
		expect(keys.v1).toBeNull();
		expect(errors).toEqual([]);
	});
});
