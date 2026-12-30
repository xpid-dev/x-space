/**
 * Milestone 4 — synthesized audio + persistent mute E2E
 * (docs/5-milestone-polish.md §3). The page stubs `AudioContext` construction so the
 * "no audio path while muted" claim is observable: while muted, cues no-op BEFORE the
 * context is created, so the counter must stay at 0 across rolls; unmuting must build
 * exactly one context on the next cue. The preference persists across reloads.
 * Seed 20 pins P0's first roll onto Ceres (buy prompt) for a deterministic flow.
 */
import { expect, type Page, test } from "@playwright/test";
import { drainAuction } from "./auction-helpers";

const MUTE_KEY = "x-space.muted.v1";
const SEED_GROWTH = 20;

/** Counts AudioContext constructions for the whole page lifetime. */
async function stubAudioContext(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const w = window as unknown as Record<string, unknown>;
		w.__audioContextCount = 0;
		const Original = w.AudioContext as { new (): object } | undefined;
		if (Original !== undefined) {
			w.AudioContext = class extends Original {
				constructor() {
					super();
					const counters = window as unknown as { __audioContextCount: number };
					counters.__audioContextCount += 1;
				}
			};
		}
	});
}

async function audioContextCount(page: Page): Promise<number> {
	return page.evaluate(() => {
		const w = window as unknown as { __audioContextCount?: number };
		return w.__audioContextCount ?? -1;
	});
}

async function launch(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("mute toggle flips state, persists across reload, and silences the synth", async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	await stubAudioContext(page);
	await launch(page);

	const toggle = page.getByTestId("mute-toggle");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await expect(toggle).toHaveAttribute("data-muted", "false");

	// Mute, then run a full turn (roll onto Ceres → pass → end turn): no cue may
	// construct an AudioContext while muted.
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await expect(toggle).toHaveAttribute("data-muted", "true");
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-pass").click();
	await drainAuction(page);
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("turn-banner-name")).toHaveText("CASSINI-2");
	expect(await audioContextCount(page)).toBe(0);

	// Unmute; the next commander's roll builds the context on its first cue.
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await page.getByTestId("cta").click();
	expect(await audioContextCount(page)).toBeGreaterThanOrEqual(1);
	// CASSINI-2's roll may land on a claim prompt — clear it so the overlay can't
	// block the next toggle click.
	if (await page.getByTestId("action-dialog").isVisible()) {
		await page.getByTestId("dialog-pass").click();
		await drainAuction(page);
	}

	// The preference survives a reload (resume keeps the board frozen state intact).
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	const stored = await page.evaluate((key) => window.localStorage.getItem(key), MUTE_KEY);
	expect(stored).toBe("true");
	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	expect(errors).toEqual([]);
});

test("muted play stays silent after reload too", async ({ page }) => {
	await stubAudioContext(page);
	await launch(page);
	await page.getByTestId("mute-toggle").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("data-muted", "true");

	await page.reload();
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Roll while still muted — the counter must remain 0.
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	expect(await audioContextCount(page)).toBe(0);
});
