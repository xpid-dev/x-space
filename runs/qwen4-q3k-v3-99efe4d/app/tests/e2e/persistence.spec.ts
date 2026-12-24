import { expect, type Page, test } from "@playwright/test";
import { endTurn, expectCredits, settleAuction, trackErrors } from "./helpers";

/**
 * Persistence E2E (Milestone 4, schema v3 in Milestone 7): every transition
 * auto-saves to localStorage, the Setup screen offers Resume / Start New Game,
 * corrupt saves are dropped, legacy v1/v2 saves migrate losslessly into v3,
 * and quit/victory clear the save. Runs at desktop and mobile viewports.
 *
 * Determinism seams: `?dice=d1,d2,…` forces exact die faces. Every assertion
 * is a web-first check — the engine settles synchronously, so no sleeps.
 */

const SAVE_KEY = "x-space/save/v3";
const LEGACY_V2_KEY = "x-space/save/v2";
const LEGACY_SAVE_KEY = "x-space/save/v1";

async function launch(page: Page): Promise<void> {
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/** Rolls 2+3 → Mercury (unclaimed) → Pass → End Turn, leaving a clean save. */
async function playOneTurn(page: Page): Promise<void> {
	await page.getByTestId("roll").click();
	const buyOpen = page.locator('[data-testid="buy-dialog"][data-state="open"]');
	await expect(buyOpen).toBeVisible();
	await page.getByTestId("pass").click();
	await expect(buyOpen).toHaveCount(0);
	await endTurn(page);
}

test("reload resumes the match with roster, credits, and round intact", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);
	await playOneTurn(page);

	// A valid envelope sits in storage.
	const saved = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	expect(saved).not.toBeNull();
	const parsed = JSON.parse(saved ?? "{}") as {
		v: number;
		state: { players: Array<{ credits: number }>; round: number };
	};
	expect(parsed.v).toBe(3);
	expect(parsed.state.players[0].credits).toBe(1500);

	// Snapshot the settled state, then reload into the Setup screen.
	const activeName = await page.locator(".hud-player-name").textContent();
	const roundText = await page.getByTestId("round").textContent();

	await page.reload();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toContainText(/2-player match/i);
	await expect(page.getByTestId("resume-panel")).toContainText(/Round 1/i);

	await page.getByTestId("resume").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.locator(".hud-player-name")).toHaveText(activeName ?? "");
	await expect(page.getByTestId("round")).toHaveText(roundText ?? "");
	await expectCredits(page, 0, 1500);
	await expectCredits(page, 1, 1500);
	expect(errors).toEqual([]);
});

test("a corrupt save is dropped and a fresh match still launches", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await page.evaluate((key) => localStorage.setItem(key, "{corrupt"), SAVE_KEY);
	await page.reload();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);

	await launch(page);
	await expect(page.getByTestId("board")).toBeVisible();
	// The fresh match overwrote the garbage with a valid save.
	const saved = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	expect(saved).not.toBeNull();
	expect(JSON.parse(saved ?? "{}").v).toBe(3);
	expect(errors).toEqual([]);
});

test("a legacy v1 save migrates losslessly into v3 with Human seats", async ({ page }) => {
	// Milestone 7 migration E2E: a real mid-match v1 payload (built by playing
	// one turn, then down-stamped to the v1 shape a Milestone 4 browser left
	// behind) must resume without data loss — every seat defaults to Human.
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);
	await playOneTurn(page);

	// Snapshot the live match, then re-stamp it as a legacy v1 save.
	const roundBefore = await page.getByTestId("round").textContent();
	const nameBefore = await page.locator(".hud-player-name").textContent();
	await page.evaluate((legacyKey) => {
		const raw = localStorage.getItem("x-space/save/v3");
		const parsed = JSON.parse(raw ?? "{}") as Record<string, unknown>;
		parsed.v = 1;
		const options = parsed.startOptions as Record<string, unknown> | undefined;
		if (options !== undefined) {
			delete options.controllers;
			delete options.aiProfiles;
		}
		localStorage.setItem(legacyKey, JSON.stringify(parsed));
		localStorage.removeItem("x-space/save/v3");
	}, LEGACY_SAVE_KEY);

	// Reloading offers the legacy match; resuming migrates it in place.
	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("round")).toHaveText(roundBefore ?? "");
	await expect(page.locator(".hud-player-name")).toHaveText(nameBefore ?? "");

	// The v3 key now holds the migrated envelope (Human seats), and the legacy
	// key is gone — the two never coexist.
	const migrated = await page.evaluate(() => {
		const raw = localStorage.getItem("x-space/save/v3");
		return {
			v3:
				raw === null
					? null
					: (JSON.parse(raw) as {
							v: number;
							startOptions?: { controllers?: string[] };
						}),
			v1: localStorage.getItem("x-space/save/v1"),
		};
	});
	expect(migrated.v3?.v).toBe(3);
	expect(migrated.v3?.startOptions?.controllers).toEqual(["human", "human"]);
	expect(migrated.v1).toBeNull();

	// And the match is fully playable after migration (the ?dice=2,3 seam is
	// live again after reload: 2+3 → Mars → Buy/Pass, exactly like a fresh turn).
	await page.getByTestId("roll").click();
	const buyOpen = page.locator('[data-testid="buy-dialog"][data-state="open"]');
	await expect(buyOpen.or(page.getByTestId("end-turn"))).toBeVisible();
	if ((await buyOpen.count()) > 0) {
		await page.getByTestId("pass").click();
		await settleAuction(page); // Milestone 7: pass may open an auction.
	}
	await expect(page.getByTestId("end-turn")).toBeVisible();
	expect(errors).toEqual([]);
});

test("a legacy v2 save migrates losslessly into v3", async ({ page }) => {
	// Milestone 7 migration E2E: a v2 payload (no auction / pending-trade state
	// — those fields did not exist yet) must resume with the negotiation fields
	// restored to null and the match fully playable.
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);
	await playOneTurn(page);

	const roundBefore = await page.getByTestId("round").textContent();
	await page.evaluate((legacyKey) => {
		const raw = localStorage.getItem("x-space/save/v3");
		const parsed = JSON.parse(raw ?? "{}") as {
			v: number;
			state: Record<string, unknown>;
		};
		parsed.v = 2;
		delete parsed.state.auction;
		delete parsed.state.pendingTrade;
		localStorage.setItem(legacyKey, JSON.stringify(parsed));
		localStorage.removeItem("x-space/save/v3");
	}, LEGACY_V2_KEY);

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("round")).toHaveText(roundBefore ?? "");

	// The v3 key holds the migrated envelope; negotiation fields are null again.
	const migrated = await page.evaluate(() => {
		const raw = localStorage.getItem("x-space/save/v3");
		return {
			v3: raw === null ? null : (JSON.parse(raw) as { v: number; state: Record<string, unknown> }),
			v2: localStorage.getItem("x-space/save/v2"),
		};
	});
	expect(migrated.v3?.v).toBe(3);
	expect(migrated.v3?.state.auction).toBeNull();
	expect(migrated.v3?.state.pendingTrade).toBeNull();
	expect(migrated.v2).toBeNull();

	// And the match is playable after migration.
	await page.getByTestId("roll").click();
	const buyOpen = page.locator('[data-testid="buy-dialog"][data-state="open"]');
	await expect(buyOpen.or(page.getByTestId("end-turn"))).toBeVisible();
	if ((await buyOpen.count()) > 0) {
		await page.getByTestId("pass").click();
		await settleAuction(page);
	}
	await expect(page.getByTestId("end-turn")).toBeVisible();
	expect(errors).toEqual([]);
});

test("Start New Game discards the save permanently", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);
	await playOneTurn(page);

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("discard-save").click();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);

	await page.reload();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("resume setup never overflows the viewport horizontally", async ({ page }) => {
	// QA-1 regression (M4 round 1): with a save present, the side-by-side resume
	// actions (~409px min-content) widened the centered .setup-inner column to
	// ~438px inside a 390px phone — every full-width child (CTAs, crew buttons,
	// ship panels, swatches, modifier copy) clipped at the right edge, with
	// .app overflow:hidden masking the overflow from audit tools. The column is
	// now capped to the grid area and the resume actions stack on narrow
	// screens; this measures every control's edges on both projects.
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);
	await playOneTurn(page);

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();

	const metrics = await page.evaluate(() => {
		const edge = (selector: string): { left: number; right: number; top: number } | null => {
			const el = document.querySelector(selector);
			if (el === null) return null;
			const r = el.getBoundingClientRect();
			return { left: r.left, right: r.right, top: r.top };
		};
		const setup = document.querySelector(".setup");
		const rects: Record<string, { left: number; right: number; top: number } | null> = {
			inner: edge(".setup-inner"),
			title: edge(".setup-title"),
			resumePanel: edge('[data-testid="resume-panel"]'),
			resumeBtn: edge('[data-testid="resume"]'),
			discardBtn: edge('[data-testid="discard-save"]'),
			count4: edge('[data-testid="count-4"]'),
			swatch: edge('[data-testid="swatch-1-3"]'),
			icon: edge('[data-testid="iconbtn-1-5"]'),
			modText: edge(".setup-mod-text"),
			launchBtn: edge('[data-testid="launch"]'),
			helpBtn: edge('[data-testid="help"]'),
			// M6: the per-seat Human/AI controller row lives inside each ship
			// card — it must stay inside the viewport too.
			seatHuman1: edge('[data-testid="seat-human-1"]'),
			seatAi1: edge('[data-testid="seat-ai-1"]'),
		};
		return {
			innerWidth: window.innerWidth,
			docScrollWidth: document.documentElement.scrollWidth,
			setupScrollWidth: setup?.scrollWidth ?? 0,
			setupClientWidth: setup?.clientWidth ?? 0,
			rects,
		};
	});

	expect(metrics.docScrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
	expect(metrics.setupScrollWidth).toBeLessThanOrEqual(metrics.setupClientWidth);
	for (const [name, rect] of Object.entries(metrics.rects)) {
		expect(rect, `${name} exists`).not.toBeNull();
		if (rect === null) continue;
		// Horizontally: nothing may poke past the viewport edge (the QA-1 clip).
		expect(rect.right, `${name} right edge`).toBeLessThanOrEqual(metrics.innerWidth + 1);
		expect(rect.left, `${name} left edge`).toBeGreaterThanOrEqual(-1);
	}
	// Vertically: the column must start at (or below) the scroll origin — tall
	// content may scroll, but the header must never be unreachable above it.
	const inner = metrics.rects.inner;
	expect(inner?.top).toBeGreaterThanOrEqual(-1);
	expect(errors).toEqual([]);
});

test("quitting a match clears the save", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/?dice=2,3");
	await launch(page);
	await playOneTurn(page);

	await page.getByTestId("quit").click();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);

	await page.reload();
	await expect(page.getByTestId("setup")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);
	expect(errors).toEqual([]);
});
