/**
 * M8 hardening E2E — the resource-teardown proofs the milestone calls for that
 * the M5 graphics / M4 audio / M6 AI specs do not already cover:
 *
 *  1. AudioContext REUSE across a reset and mode toggles. sfx.ts lazily creates
 *     ONE module-level AudioContext and never closes it (reuse, not per-voice
 *     close). The audit must prove no ADDITIONAL context is ever constructed —
 *     the context count stays pinned at 1 across a New Game and graphics flips.
 *  2. A rapid mode-toggle + resetToSetup stress. graphics.spec proves the
 *     toggle/unmount teardown via a full reload; this drives the STORE-level
 *     reset path (resetToSetup) interleaved with rapid Enhanced↔Classic flips
 *     and asserts the rAF/WAAPI accounting never accumulates an orphaned loop —
 *     with zero uncaught pageerror / console.error events throughout.
 *
 * No wall-clock sleeps: every wait is a settled-state poll or a support.ts
 * helper, per the test-determinism gate.
 */
import { expect, test } from "@playwright/test";
import {
	collectErrors,
	endTurn,
	ensureEnhanced,
	getAnimationStats,
	getAudioStats,
	getGraphicsMode,
	roll,
	startMatch,
} from "./support";

/** The init script body (same spy audio.spec uses): counts context creations. */
function installAudioSpy(): void {
	const w = window as unknown as {
		__oscStarts: number;
		__audioContexts: number;
		AudioContext: typeof AudioContext;
	};
	w.__oscStarts = 0;
	w.__audioContexts = 0;
	const Original = w.AudioContext;
	w.AudioContext = class extends Original {
		constructor(...args: ConstructorParameters<typeof AudioContext>) {
			super(...args);
			w.__audioContexts += 1;
		}
	};
	const originalStart = OscillatorNode.prototype.start;
	OscillatorNode.prototype.start = function (...args: Parameters<OscillatorNode["start"]>) {
		w.__oscStarts += 1;
		return originalStart.apply(this, args);
	};
}

test.describe("resource teardown (M8 hardening)", () => {
	test("the AudioContext is reused — no extra context across reset and toggles", async ({
		page,
	}) => {
		await page.addInitScript(installAudioSpy);
		const errors = collectErrors(page);
		await startMatch(page);

		// First roll: the dice blips synthesize through exactly one lazily-created
		// AudioContext (space 3 = Andromeda, an unclaimed galaxy → buy prompt).
		await roll(page, 0, 1, 2, "3");
		await expect.poll(async () => (await getAudioStats(page)).contexts).toBe(1);
		await endTurn(page); // drain the buy/auction, hand over

		// Reset through the STORE seam — no navigation, so the module-level
		// context and the init-script counter both survive.
		await page.evaluate(() => window.__spaceMonopoly?.resetToSetup());
		await expect(page.getByTestId("launch-button")).toBeVisible();

		// A fresh match WITHOUT navigating. A sound here must reuse the one
		// context: the mute toggle's unmute tick (HudPanel plays playSfx("click")
		// on unmute) is a game-state-free trigger — oscillators fire, but no
		// second AudioContext is constructed. (A second ROLL would be fragile:
		// landing on Cosmic Anomaly can draw Hyperjump, moving the token on.)
		await page.getByTestId("crew-2").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();
		const before = (await getAudioStats(page)).oscStarts;
		await page.getByTestId("mute-toggle").click(); // mute (silent by design)
		await page.getByTestId("mute-toggle").click(); // unmute → audible tick
		await expect.poll(async () => (await getAudioStats(page)).oscStarts).toBeGreaterThan(before);
		expect((await getAudioStats(page)).contexts).toBe(1);

		// Mode toggles never spin up another context either.
		const toggle = page.getByTestId("graphics-toggle");
		await toggle.click();
		await toggle.click();
		expect((await getAudioStats(page)).contexts).toBe(1);
		expect(errors).toEqual([]);
	});

	test("rapid mode toggles + a mid-flow reset leave zero orphaned loops and zero errors", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await startMatch(page);
		await ensureEnhanced(page);
		await roll(page, 0, 1, 2, "3");
		await endTurn(page);

		// Hammer the Enhanced↔Classic toggle — each flip starts or cancels the
		// backdrop rAF loop; none may be orphaned.
		const toggle = page.getByTestId("graphics-toggle");
		for (let flip = 0; flip < 6; flip += 1) await toggle.click();

		// Settle on Classic explicitly so the expected live-loop count is 0.
		const info = await getGraphicsMode(page);
		if (info.mode !== "classic") await toggle.click();
		await expect
			.poll(async () => (await getAnimationStats(page)).rafLive, { timeout: 5000 })
			.toBe(0);

		// Reset mid-flow (store-level unmount — not a reload), then relaunch.
		await page.evaluate(() => window.__spaceMonopoly?.resetToSetup());
		await expect(page.getByTestId("launch-button")).toBeVisible();
		await page.getByTestId("crew-2").click();
		await page.getByTestId("launch-button").click();
		await expect(page.getByTestId("board")).toBeVisible();

		// The accounting invariant: every rAF start is mirrored by a cancel (no
		// orphans), the fresh Classic board runs zero loops, no WAAPI leaks.
		const stats = await getAnimationStats(page);
		expect(stats.rafStarts).toBe(stats.rafCancels);
		expect(stats.rafLive).toBe(0);
		expect(stats.waapiLive).toBe(0);
		expect(errors).toEqual([]);
	});
});
