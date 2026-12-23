/**
 * Audio E2E (M4): the synthesized SFX stack spins up an AudioContext on the
 * first gesture, stays silent while muted, and the mute preference persists
 * across reloads independently of the match save. The init script counts
 * AudioContext constructions and OscillatorNode.start calls — deterministic
 * proof that sound is (and isn't) synthesized, with no audio assets.
 */
import { expect, test } from "@playwright/test";
import {
	collectErrors,
	endTurn,
	getAudioStats,
	roll,
	startMatch,
	waitForAutosave,
} from "./support";

/** The init script body: counts AudioContext creations and oscillator starts. */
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

test("sounds synthesize after the first gesture and respect mute", async ({ page }) => {
	await page.addInitScript(installAudioSpy);
	const errors = collectErrors(page);
	await startMatch(page);

	// First roll: the dice rattle + step blips synthesize oscillators through
	// exactly one lazily-created AudioContext.
	await roll(page, 0, 1, 2, "3");
	await expect.poll(async () => (await getAudioStats(page)).oscStarts).toBeGreaterThan(0);
	const live = await getAudioStats(page);
	expect(live.contexts).toBe(1);
	await endTurn(page); // pass on Andromeda, hand over — dialogs clear

	// Mute → the next roll synthesizes nothing new.
	await page.getByTestId("mute-toggle").click();
	const before = (await getAudioStats(page)).oscStarts;
	await roll(page, 1, 2, 2, "4"); // Cosmic Anomaly — card draw, still silent
	const after = (await getAudioStats(page)).oscStarts;
	expect(after).toBe(before);
	await endTurn(page); // dismiss the card dialog, hand over

	// Unmuting resumes synthesis (the click tick itself is the proof).
	await page.getByTestId("mute-toggle").click();
	await expect.poll(async () => (await getAudioStats(page)).oscStarts).toBeGreaterThan(after);
	expect(errors).toEqual([]);
});

test("the mute toggle persists across reloads", async ({ page }) => {
	const errors = collectErrors(page);
	await startMatch(page);

	const toggle = page.getByTestId("mute-toggle");
	await expect(toggle).toBeVisible();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");

	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	const stored = await page.evaluate(() => localStorage.getItem("x-space.mute"));
	expect(stored).toBe("true");

	await waitForAutosave(page);
	await page.reload();
	// The preference survives the reload independent of the match save.
	await page.getByTestId("resume-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "true");

	// …and unmuting sticks too.
	await page.getByTestId("mute-toggle").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "false");
	expect(await page.evaluate(() => localStorage.getItem("x-space.mute"))).toBe("false");
	expect(errors).toEqual([]);
});
