/**
 * End-to-end coverage for the Enhanced Visuals backdrop (docs/6-milestone-graphics.md).
 *
 * Determinism rules (docs/ENGINEERING.md §4): every fixture runs against the
 * BUILT SPA with `?e2e=1`, drives state through `window.__SM` (never patched
 * `Math.random`), and never sleeps on arbitrary durations — every wait
 * asserts a SETTLED fact: the token's exact destination space and/or a fully
 * idle animation state (`document.getAnimations()` / `token.getAnimations()`
 * empty). The idle probes double as the "no runaway rAF/fill effects" gate:
 * anything that kept an animation alive past its effect window would keep the
 * probe spinning instead of resolving.
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	// eslint-disable-next-line @typescript-eslint/no-empty-interface -- the biome override for interfaces is off
	interface Window {
		__SM?: TestApi;
	}
}

/** Tracks console/page errors for the whole test (the acceptance bar is zero). */
function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

/** Waits until `token-p<index>` SETTLED at `space`: settled data-space AND no running animations. */
async function settleToken(page: Page, playerIndex: number, space: number): Promise<void> {
	await page.waitForFunction(
		([index, destination]) => {
			const token = document.querySelector<HTMLElement>(`[data-testid="token-p${index}"]`);
			if (!token) return false;
			return token.dataset.space === String(destination) && token.getAnimations().length === 0;
		},
		[playerIndex, space] as [number, number],
	);
}

/**
 * Animations CURRENTLY playing with a MEANINGFUL duration: > 250 ms effects or
 * infinite loops. The board's chrome keeps micro-transition/entry animations
 * (dialog veil, button transitions — all ≤ 150 ms, and under reduced motion
 * the global `prefers-reduced-motion` CSS guard craters even those to 0.01 ms);
 * a calm board must have NONE playing. A broken reduced-motion guard would run
 * a ~700 ms glide/wake here, and any runaway effect keeps spinning instead of
 * draining — which is exactly what this probe catches.
 */
function longEffects(page: Page): Promise<number> {
	return page.evaluate(
		() =>
			document.getAnimations().filter((a) => {
				const t = a.effect?.getTiming() as Record<string, unknown>;
				return (
					a.playState === "running" && ((t?.duration as number) > 250 || t?.iterations === Infinity)
				);
			}).length,
	);
}

/**
 * Whole-document idle probe (scoped like `audio.spec`'s helper): resolves once
 * NO >250 ms effect and NO infinite animation plays any more. The window
 * covers the effect lifetime plus the ~1.25 s auto-expiry, so a runaway
 * rAF/CSS effect keeps the probe spinning (timeout) instead of resolving —
 * that is the leak gate.
 */
async function waitIdle(page: Page, timeout = 2_500): Promise<void> {
	await page.waitForFunction(
		() =>
			document.getAnimations().every((a) => {
				const t = a.effect?.getTiming() as Record<string, unknown>;
				return (t?.duration as number) <= 250 && t?.iterations !== Infinity;
			}),
		undefined,
		{ timeout },
	);
}

/** Answer whatever action dialog is open (landing prompts block End Turn). */
async function answerPrompts(page: Page): Promise<void> {
	const dialog = page.getByTestId("action-dialog");
	if (await dialog.isVisible()) {
		const skip = page.getByTestId("dialog-skip");
		if (await skip.isVisible()) {
			await skip.click();
		} else {
			await page.getByTestId("dialog-pass").click();
		}
		await expect(dialog).toBeHidden();
	}
}

const graphicsSnapshot = (page: Page) =>
	page.evaluate(() => (window.__SM ? window.__SM.graphics() : undefined));

/** Start a match through the seam and pin the VIEW TIER so fixtures are device-independent. */
async function seedMatch(page: Page, mode: "classic" | "enhanced" = "enhanced"): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate(() => window.__SM?.start(2));
	await expect(page.getByTestId("board-screen")).toBeVisible();
	await page.evaluate((m) => window.__SM?.setGraphics(m), mode);
}

test("the default graphics tier follows the hardware probe, and the mid-game toggle tears the backdrop down cleanly", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	// Device probe ran BEFORE the first render: healthy hardware (≥4 cores,
	// canvas, motion allowed) defaults to Enhanced; weaker devices default to
	// the calm Classic HUD.
	const cores = await page.evaluate(() => navigator.hardwareConcurrency);
	const initial = await graphicsSnapshot(page);
	expect(initial?.mode).toBe(cores >= 4 ? "enhanced" : "classic");

	await page.evaluate(() => window.__SM?.start(2));
	await expect(page.getByTestId("board-screen")).toBeVisible();

	// Mid-game toggle (the acceptance gesture): switch AWAY from whatever the
	// device defaulted to — the match is never reset, and the canvas/loop tier
	// flips instantly because graphics mode is a pure view-layer preference.
	const before = await graphicsSnapshot(page);
	await page.getByTestId("graphics-toggle").click();
	const flipped = await graphicsSnapshot(page);
	expect(flipped?.mode).toBe(before?.mode === "enhanced" ? "classic" : "enhanced");

	if (flipped?.mode === "classic") {
		// Healthy device path: Enhanced (with its ONE registered rAF loop from
		// page load) → Classic tears the canvas AND the loop down for good.
		await expect(page.getByTestId("starfield")).toHaveCount(0);
		const after = await graphicsSnapshot(page);
		expect(after?.activeLoops).toBe(0);
	} else {
		// Weak-device path: Classic → Enhanced mounts the canvas + exactly one loop…
		await page.waitForFunction(() => (window.__SM?.graphics().activeLoops ?? -1) === 1);
		await expect(page.getByTestId("starfield")).toBeVisible();

		// …and a NEW MATCH (remount) must tear the old canvas + loop down
		// first: a second concurrent loop is exactly the leak this gate exists
		// to catch.
		await page.evaluate(() => window.__SM?.start(4));
		await expect(page.getByTestId("board-screen")).toBeVisible();
		await page.waitForFunction(() => (window.__SM?.graphics().activeLoops ?? -1) === 1);

		// Toggle back to Classic: canvas unmounts and the loop count returns to zero.
		await page.getByTestId("graphics-toggle").click();
		const after = await graphicsSnapshot(page);
		expect(after?.activeLoops).toBe(0);
		await expect(page.getByTestId("starfield")).toHaveCount(0);
	}

	expect(errors).toEqual([]);
});

test("Enhanced Visuals: the Earth Flyby pays a +200 CR badge that rides the fly and expires with its turn", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page); // pinned to Enhanced (device-independent)

	// 4+6 from space 24 wraps through Earth (spaces 27 → 0 → 1 …) and lands on 6.
	// The engine's `grant` flag (200 CR) is true → the +200 CR badge rides the
	// fly over the Earth anchor — it renders ONLY while a grant was paid.
	await page.evaluate(() => window.__SM?.place(0, 24));
	await page.evaluate(() => window.__SM?.roll([4, 6]));
	await expect(page.locator('[data-fx="flyby"]')).toBeVisible();
	await settleToken(page, 0, 6); // stepped fly settled on space 6…
	await waitIdle(page); // …and the document plays NOTHING long any more (leak gate)
	await expect(page.locator('[data-fx="flyby"]')).toHaveCount(0); // auto-expired with its turn

	// A hand-off plus a move that never crosses Earth must NEVER show the badge.
	await answerPrompts(page); // the Earth-cross landing keeps its prompt until answered
	await page.evaluate(() => window.__SM?.endTurn());
	await page.evaluate(() => window.__SM?.roll([2, 3])); // p1 travels 1..5 — no Earth crossing
	await settleToken(page, 1, 5);
	await expect(page.locator('[data-fx="flyby"]')).toHaveCount(0);
});

test("Enhanced Visuals: the 14-space Wormhole Transit flies as one chord across the void and releases its streak afterwards", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);

	// 3+3 from space 1: tile-by-tile to Alpha (7), then ONE chained exit chord to Beta (21).
	await page.evaluate(() => window.__SM?.place(0, 1));
	await page.evaluate(() => window.__SM?.roll([3, 3]));
	// The transient warp streak anchors to the chord (7 → 21) the moment the
	// turn settles — no separate prompt, exactly like the rules demand.
	await expect(page.locator('[data-fx="warp"]')).toBeVisible();
	await settleToken(page, 0, 21); // chained gate exit lands on Beta (no prompt there)
	await waitIdle(page); // streak, wake and step runners all stopped playing
	await expect(page.locator('[data-fx="warp"]')).toHaveCount(0); // auto-expired with its turn

	expect(errors).toEqual([]);
});

test("Enhanced Visuals: the trapped Event Horizon marker persists while held and clears on escape with a fully idle board", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page);

	// 4+6 from space 4 drives p0 straight into the Black Hole (14) → trapped.
	// (The token probe is TOKEN-scoped, so the infinite ring spin can never
	// wedge it — a token settles while its vortex keeps swirling.)
	await page.evaluate(() => window.__SM?.place(0, 4));
	await page.evaluate(() => window.__SM?.roll([4, 6]));
	await expect(page.locator('[data-fx="vortex"]')).toBeVisible(); // rings mark the trap
	await settleToken(page, 0, 14);
	await expect(page.locator('[data-fx="vortex"]')).toBeVisible(); // …and it persists while trapped

	// Hand off; p1 spends its whole turn while the Event Horizon still holds p0.
	await page.evaluate(() => window.__SM?.endTurn());
	await page.evaluate(() => window.__SM?.roll([2, 3])); // p1 travels 1..5
	await settleToken(page, 1, 5);
	await answerPrompts(page);

	// Back with p0 (still held): paying the fuel fee frees the ship, which
	// unmounts the marker — and afterwards the ENTIRE board returns to a fully
	// idle animation state (the clean-teardown proof).
	await page.evaluate(() => window.__SM?.endTurn());
	await expect(page.locator('[data-fx="vortex"]')).toBeVisible();
	await page.evaluate(() => window.__SM?.payFuel());
	await expect(page.locator('[data-fx="vortex"]')).toHaveCount(0);
	await waitIdle(page, 4_000);

	expect(errors).toEqual([]);
});
