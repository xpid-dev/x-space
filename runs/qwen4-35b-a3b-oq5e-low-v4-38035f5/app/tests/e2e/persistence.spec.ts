/**
 * Milestone 4 — persistence E2E (docs/5-milestone-polish.md §1) + Milestone 6/7
 * save migrations (docs/7 §4, docs/8 §4): auto-save after every transition,
 * Resume/New Game on reload, corrupt-save degradation, and concrete legacy
 * fixtures migrating losslessly into schema v3 (v1: all seats Human, no AI stream;
 * v2: seats + AI stream kept; both gain null auction/trade sessions). Legacy keys
 * are removed after migration (no resurrection). Seeds run under
 * `prefers-reduced-motion: reduce`; Playwright isolates localStorage per context,
 * so each test owns its save lifecycle. Resume lands ships at their saved
 * destinations instantly (state is saved pre-choreography) — asserted as state,
 * never as animation.
 */
import { expect, type Page, test } from "@playwright/test";
import {
	LEGACY_SAVE_KEY_V1,
	LEGACY_SAVE_KEY_V2,
	SAVE_KEY,
	SAVE_VERSION,
} from "../../src/lib/stores/persistence";

const SEED_GROWTH = 20; // P0 rolls onto Ceres (08) → buy prompt on the first roll.

/** Parse a stored payload into a typed record (unknown → checked cast). */
function parseJson(raw: string): Record<string, unknown> {
	const parsed: unknown = JSON.parse(raw);
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		return {};
	}
	return parsed as Record<string, unknown>;
}

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, seed: number): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${seed}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("reload mid-decision offers Resume and restores the exact pending prompt", async ({
	page,
}) => {
	const errors = await trackErrors(page);
	await launch(page, SEED_GROWTH);

	// Roll onto Ceres → the buy prompt opens (decision phase, save persisted).
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await expect(page.getByTestId("dialog-space")).toHaveText("Ceres");

	// Reload WITHOUT the seed seam: Setup must detect the saved mission.
	await page.goto("/");
	const resumePanel = page.getByTestId("resume-panel");
	await expect(resumePanel).toBeVisible();
	await expect(page.getByTestId("resume-summary")).toContainText("IN PROGRESS");
	await expect(page.getByTestId("resume-summary")).toContainText("ROUND 01");

	// Resume restores the exact state — the same pending claim prompt re-opens.
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await expect(page.getByTestId("dialog-space")).toHaveText("Ceres");
	await expect(page.getByTestId("active-commander")).toHaveText("VANGUARD-1");
	await expect(page.getByTestId("deck-round")).toHaveText("ROUND 01");
	expect(errors).toEqual([]);
});

test("resume after END TURN restores commander and ownership exactly", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page, SEED_GROWTH);

	// Claim Ceres, hand the bridge over — two transitions, both persisted.
	// (Round only advances when the scan wraps past seat 0, so P0's END TURN
	// lands on ROUND 01 with CASSINI-2 on the bridge.)
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-claim").click();
	await expect(page.getByTestId("cta")).toContainText("END TURN");
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("active-commander")).toHaveText("CASSINI-2");
	await expect(page.getByTestId("deck-round")).toHaveText("ROUND 01");

	await page.goto("/");
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("active-commander")).toHaveText("CASSINI-2");
	await expect(page.getByTestId("deck-round")).toHaveText("ROUND 01");
	// Ceres (08) stays claimed by VANGUARD-1 across the reload.
	await expect(page.locator('[data-testid="tile-8"]')).toHaveAttribute("data-owner", "0");
	expect(errors).toEqual([]);
});

test("corrupt and version-mismatched saves degrade to a clean Setup", async ({ page, context }) => {
	const errors = await trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });

	// Inject a corrupt save before any app script runs.
	await context.addInitScript(
		([key]) => {
			window.localStorage.setItem(key as string, "{{{ truncated json");
		},
		[SAVE_KEY],
	);
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);
	expect(errors).toEqual([]);

	// A well-formed save from a future schema version is dropped the same way.
	await context.addInitScript(
		([key]) => {
			window.localStorage.setItem(
				key as string,
				JSON.stringify({
					version: 999,
					savedAt: 1,
					victoryAcked: false,
					diceRngState: null,
					deckRngState: null,
					state: { players: [] },
				}),
			);
		},
		[SAVE_KEY],
	);
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("legacy v1 saves migrate losslessly into v3 with all-Human seats", async ({
	page,
	context,
}) => {
	const errors = await trackErrors(page);
	await launch(page, SEED_GROWTH);

	// Progress the match, then capture the live payload and demote it to the exact
	// v1 envelope (version 1, no seat/AI/session fields) — a concrete legacy fixture.
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-claim").click();
	const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
	expect(raw).not.toBeNull();
	const payload = parseJson(raw ?? "");
	expect(payload.version).toBe(SAVE_VERSION);
	const legacyState = { ...(payload.state as Record<string, unknown>) };
	delete legacyState.auction;
	delete legacyState.trade;
	const legacy: Record<string, unknown> = { ...payload, version: 1, state: legacyState };
	delete legacy.seats;
	delete legacy.aiRngState;

	// Plant the legacy fixture in a fresh context state (v3 + v2 keys removed).
	await context.addInitScript(
		([v3Key, v2Key, v1Key, fixture]) => {
			window.localStorage.removeItem(v3Key as string);
			window.localStorage.removeItem(v2Key as string);
			window.localStorage.setItem(v1Key as string, fixture as string);
		},
		[SAVE_KEY, LEGACY_SAVE_KEY_V2, LEGACY_SAVE_KEY_V1, JSON.stringify(legacy)],
	);
	await page.goto("/");

	// The migrated save drives the Resume panel — no data loss, no crash.
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await expect(page.getByTestId("resume-summary")).toContainText("IN PROGRESS");
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	// Ceres (08) stays claimed by VANGUARD-1 across the migration.
	await expect(page.locator('[data-testid="tile-8"]')).toHaveAttribute("data-owner", "0");

	// The legacy key is removed (no resurrection) and the v3 key holds the migration:
	// version 3, every seat defaulted to Human, progress byte-intact, sessions null.
	const keys = await page.evaluate(
		([v3Key, v1Key]) => ({
			v3: window.localStorage.getItem(v3Key as string),
			v1: window.localStorage.getItem(v1Key as string),
		}),
		[SAVE_KEY, LEGACY_SAVE_KEY_V1],
	);
	expect(keys.v1).toBeNull();
	const migrated = parseJson(keys.v3 ?? "{}");
	expect(migrated.version).toBe(SAVE_VERSION);
	expect(migrated.seats).toEqual([
		{ controller: "human", profile: "conservative" },
		{ controller: "human", profile: "conservative" },
	]);
	expect(migrated.state).toEqual({ ...legacyState, auction: null, trade: null });
	expect(migrated.aiRngState).toBeNull();
	expect(errors).toEqual([]);
});

test("legacy v2 saves migrate losslessly into v3 (seats + AI stream kept)", async ({
	page,
	context,
}) => {
	const errors = await trackErrors(page);
	await launch(page, SEED_GROWTH);

	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-claim").click();
	const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
	expect(raw).not.toBeNull();
	const payload = parseJson(raw ?? "");
	// Demote to the exact v2 envelope: version 2, state without the v3 session fields.
	const legacyState = { ...(payload.state as Record<string, unknown>) };
	delete legacyState.auction;
	delete legacyState.trade;
	const legacy: Record<string, unknown> = { ...payload, version: 2, state: legacyState };

	await context.addInitScript(
		([v3Key, v2Key, fixture]) => {
			window.localStorage.removeItem(v3Key as string);
			window.localStorage.setItem(v2Key as string, fixture as string);
		},
		[SAVE_KEY, LEGACY_SAVE_KEY_V2, JSON.stringify(legacy)],
	);
	await page.goto("/");

	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.locator('[data-testid="tile-8"]')).toHaveAttribute("data-owner", "0");

	const keys = await page.evaluate(
		([v3Key, v2Key]) => ({
			v3: window.localStorage.getItem(v3Key as string),
			v2: window.localStorage.getItem(v2Key as string),
		}),
		[SAVE_KEY, LEGACY_SAVE_KEY_V2],
	);
	expect(keys.v2).toBeNull();
	const migrated = parseJson(keys.v3 ?? "{}");
	expect(migrated.version).toBe(SAVE_VERSION);
	// Seats + AI stream survive; the v3 sessions are injected as null.
	expect(migrated.seats).toEqual(payload.seats);
	expect(migrated.aiRngState).toBe(payload.aiRngState);
	expect(migrated.state).toEqual({ ...legacyState, auction: null, trade: null });
	expect(errors).toEqual([]);
});

test("START NEW GAME discards the save; the next launch starts clean", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page, SEED_GROWTH);
	await page.getByTestId("new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	// The abort cleared the persisted save — no resume panel lingers.
	const saved = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
	expect(saved).toBeNull();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);

	// And a fresh launch still works end to end.
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("deck-round")).toHaveText("ROUND 01");
	expect(errors).toEqual([]);
});

test("a fresh launch overwrites the save and resume reflects the new match", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page, SEED_GROWTH);

	// Back to Setup via NEW GAME (save cleared), then relaunch with 3 commanders.
	await page.getByTestId("new-game").click();
	await page.getByTestId("crew-3").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("deck-round")).toHaveText("ROUND 01");

	await page.goto("/");
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await expect(page.getByTestId("resume-summary")).toContainText("3 COMMANDERS");
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.locator('[data-testid^="fleet-chip-"]')).toHaveCount(3);
	expect(errors).toEqual([]);
});
