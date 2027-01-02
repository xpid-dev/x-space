import { expect, type Page, test } from "@playwright/test";

/**
 * M8 hardening: app-shell smoke + resource-teardown proof. Every test below
 * interrupts the board mid-animation (flight choreography, AI turn beats,
 * ring↔stack mode switches) and asserts the store survives with zero
 * pageerror/console.error events — the view-layer contract that no orphaned
 * rAF loop, timer, or listener leaks across mode toggles, resets, and
 * mid-turn unmounts (docs/9-milestone-hardening.md §2).
 */

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function seamState(page: Page) {
	return page.evaluate(() => window.__xspace?.getState() ?? null);
}

async function launchMission(page: Page, aiSeat1 = false): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	if (aiSeat1) {
		await page.locator(".seat-card").nth(1).locator('[data-action="seat-ai"]').click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
}

/** ROLL DICE with a deterministic queue, then wait for the flight to settle. */
async function rollAndWait(page: Page): Promise<void> {
	await quietLanding(page);
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	await expect
		.poll(async () => page.evaluate(() => window.__xspace?.isBusy() ?? false), {
			timeout: 15_000,
			message: "choreography settles",
		})
		.toBe(false);
}

/**
 * Parks seat 0 two tiles before Earth so the seeded roll lands QUIETLY on
 * Earth (kind "earth" → no landing prompt, phase stays rolling) — the
 * teardown flows need a settled turn, not a dialog lottery.
 */
async function quietLanding(page: Page): Promise<void> {
	await page.evaluate(() => {
		const seam = window.__xspace;
		if (!seam) throw new Error("window.__xspace test seam is missing");
		seam.setPosition(0, 26);
		seam.seedRolls([[1, 1]]);
	});
}

test("app shell renders without console or page errors", async ({ page }) => {
	const errors = trackErrors(page);
	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	expect(errors).toEqual([]);
});

test("HELP round-trip mid-flight remounts the board clean", async ({ page }) => {
	const errors = trackErrors(page);
	await launchMission(page);
	await quietLanding(page);
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	// HELP is deliberately NOT busy-guarded — interrupt the flight itself.
	await page.getByRole("button", { name: "HELP" }).click();
	await expect(page.getByRole("button", { name: /BACK TO BOARD/i })).toBeVisible();
	await page.getByRole("button", { name: /BACK TO BOARD/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
	await expect
		.poll(async () => page.evaluate(() => window.__xspace?.isBusy() ?? false), {
			timeout: 15_000,
			message: "choreography settles after remount",
		})
		.toBe(false);
	const state = await seamState(page);
	expect(state).not.toBeNull();
	expect(state?.phase).toBe("rolling");
	expect(errors).toEqual([]);
});

test("NEW GAME reset lands clean mid-AI-turn", async ({ page }) => {
	const errors = trackErrors(page);
	await launchMission(page, true); // seat 1 is the AI pilot
	await rollAndWait(page);
	await page.getByRole("button", { name: /END TURN/i }).click();
	// The AI turn runs through several paced beats; catch it mid-loop.
	await expect
		.poll(async () => (await seamState(page))?.currentPlayerIndex ?? -1, {
			timeout: 15_000,
			message: "AI turn starts",
		})
		.toBe(1);
	// NEW GAME re-enables between beats (busy-guarded only around choreography).
	await expect(page.locator('[data-action="new-game"]')).toBeEnabled();
	await page.locator('[data-action="new-game"]').click();
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	expect(await seamState(page)).toBeNull();
	// A fresh mission boots clean on the same page — no stranded timers.
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
	await rollAndWait(page);
	expect(errors).toEqual([]);
});

test("graphics mode toggle mid-flight never breaks the choreography", async ({ page }) => {
	const errors = trackErrors(page);
	await launchMission(page);
	const fxButton = page.locator('[data-action="toggle-graphics"]');
	if (!(await fxButton.isVisible())) {
		// Under prefers-reduced-motion the FX toggle is hidden by design —
		// nothing to interrupt; still prove the interrupted-shell contract.
		expect(errors).toEqual([]);
		return;
	}
	const modeBefore = await fxButton.getAttribute("data-graphics");
	await quietLanding(page);
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	await fxButton.click(); // mid-flight: the toggle is acceptance-critical
	await fxButton.click(); // and back again
	await expect
		.poll(async () => page.evaluate(() => window.__xspace?.isBusy() ?? false), {
			timeout: 15_000,
			message: "choreography settles after toggle",
		})
		.toBe(false);
	await expect(fxButton).toHaveAttribute("data-graphics", modeBefore ?? "");
	expect(errors).toEqual([]);
});

test("ring↔stack viewport switch mid-flight keeps the board clean", async ({ page }) => {
	const errors = trackErrors(page);
	await launchMission(page);
	const size = page.viewportSize();
	expect(size).not.toBeNull();
	if (!size) return;
	// Flip orientation mid-flight: portrait boards stack, landscape boards ring.
	const swapped = { width: size.height, height: size.width };
	await quietLanding(page);
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	await page.setViewportSize(swapped);
	await page.setViewportSize(size);
	await expect
		.poll(async () => page.evaluate(() => window.__xspace?.isBusy() ?? false), {
			timeout: 15_000,
			message: "choreography settles after mode switch",
		})
		.toBe(false);
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
	const state = await seamState(page);
	expect(state?.phase).toBe("rolling");
	expect(errors).toEqual([]);
});
