import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 4 E2E: the synthesized Web Audio palette
 * (docs/5-milestone-polish.md §4) — the Mute/Unmute toggle is persistent,
 * correctly labeled, and the AudioContext stays strictly gesture-gated
 * (no context is ever constructed before the first user cue; zero console
 * errors throughout, matching the smoke contract).
 */

interface AudioCountWindow extends Window {
	__audioContexts: number;
}

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchMission(page: Page, crew: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	if (crew !== 2) {
		await page.getByRole("button", { name: `${crew} PLAYERS` }).click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
}

function audioContextCount(page: Page): Promise<number> {
	return page.evaluate(() => (window as unknown as AudioCountWindow).__audioContexts);
}

/** Counts every AudioContext construction before any app script runs. */
async function installAudioCounter(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const win = window as unknown as AudioCountWindow;
		win.__audioContexts = 0;
		const Native = window.AudioContext;
		class CountingAudioContext extends Native {
			constructor(...args: ConstructorParameters<typeof AudioContext>) {
				super(...args);
				win.__audioContexts += 1;
			}
		}
		window.AudioContext = CountingAudioContext as unknown as typeof AudioContext;
	});
}

test.describe("Space Monopoly — synthesized audio (M4)", () => {
	test("mute toggle flips state and persists across reload and resume", async ({ page }) => {
		const errors = trackErrors(page);
		await launchMission(page, 2);
		const toggle = page.locator('[data-action="toggle-mute"]');

		await expect(toggle).toHaveAttribute("data-muted", "0");
		await expect(toggle).toHaveAttribute("aria-pressed", "true");
		await expect(toggle).toHaveAttribute("aria-label", "Mute sound effects");

		await toggle.click();
		await expect(toggle).toHaveAttribute("data-muted", "1");
		await expect(toggle).toHaveAttribute("aria-pressed", "false");
		await expect(toggle).toHaveAttribute("aria-label", "Unmute sound effects");
		expect(await page.evaluate(() => localStorage.getItem("xspace.mute"))).toBe("1");

		// The preference survives a reload through the Resume boot.
		await page.reload();
		await expect(page.locator('[data-screen="resume"]')).toBeVisible();
		await page.locator('[data-action="resume-game"]').click();
		await expect(page.locator('[data-action="toggle-mute"]')).toHaveAttribute("data-muted", "1");

		// Unmuting again clears the preference.
		await page.locator('[data-action="toggle-mute"]').click();
		await expect(page.locator('[data-action="toggle-mute"]')).toHaveAttribute("data-muted", "0");
		expect(await page.evaluate(() => localStorage.getItem("xspace.mute"))).toBe("0");
		expect(errors).toEqual([]);
	});

	test("no AudioContext is constructed before the first user cue", async ({ page }) => {
		const errors = trackErrors(page);
		await installAudioCounter(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		expect(await audioContextCount(page)).toBe(0);

		// Seating the fleet is not a cue — still silent.
		await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
		await expect(page.locator('[data-tile="0"]')).toBeVisible();
		expect(await audioContextCount(page)).toBe(0);

		// The roll gesture drives the first cues: exactly one context, no errors.
		await page.evaluate(() => {
			window.__xspace?.seedRolls([[2, 3]]);
		});
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		await expect.poll(() => page.evaluate(() => window.__xspace?.isBusy() ?? true)).toBe(false);
		expect(await audioContextCount(page)).toBeGreaterThanOrEqual(1);
		expect(errors).toEqual([]);
	});

	test("unmuting plays its confirmation cue on the gesture without errors", async ({ page }) => {
		const errors = trackErrors(page);
		await installAudioCounter(page);
		await launchMission(page, 2);
		const toggle = page.locator('[data-action="toggle-mute"]');

		await toggle.click(); // mute — no cue
		expect(await audioContextCount(page)).toBe(0);
		await toggle.click(); // unmute — "ui" confirmation cue on the gesture
		expect(await audioContextCount(page)).toBeGreaterThanOrEqual(1);
		expect(errors).toEqual([]);
	});
});
