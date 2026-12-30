/**
 * Milestone 6 — AI Pilot E2E (docs/7-milestone-ai-opponents.md §5).
 *
 * Covers: per-seat Human/AI configuration on the Setup screen, an AI Pilot taking a
 * full paced turn unattended in a mixed match (control locking + handback), the
 * persisted AI Speed toggle across reload + resume, a clean NEW GAME abort mid-AI-
 * turn (zero orphan timers/console errors), and an All-AI spectator match that
 * progresses with zero human input. Runs at both desktop and mobile viewports;
 * assertions are web-first (no blind sleeps). Seed 20 pins P0's first roll onto
 * Ceres (buy prompt) for a deterministic human opening.
 */
import { expect, type Page, test } from "@playwright/test";
import { SAVE_KEY } from "../../src/lib/stores/persistence";

const SEED_GROWTH = 20;

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, seed: number, reduced: boolean): Promise<void> {
	if (reduced) {
		await page.emulateMedia({ reducedMotion: "reduce" });
	}
	await page.goto(`/?seed=${seed}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("an AI Pilot seat takes a full, paced turn unattended in a mixed match", async ({ page }) => {
	const errors = await trackErrors(page);
	// Normal motion: the AI beats must be readable, so no reduced-motion collapse.
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();

	// Seat 1 becomes an AI Pilot; the profile picker opens with the strategy blurbs.
	await page.getByTestId("seat-1-controller-ai").click();
	await expect(page.getByTestId("seat-1-profile-conservative")).toBeVisible();
	await expect(page.getByTestId("seat-1-profile-conservative")).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await page.getByTestId("seat-1-profile-aggressive").click();
	await expect(page.getByTestId("seat-1-profile-aggressive")).toHaveAttribute(
		"aria-pressed",
		"true",
	);

	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	// The fleet chip carries the controller metadata.
	await expect(page.getByTestId("fleet-chip-1")).toHaveAttribute("data-controller", "ai");

	// Human opening: seed 20 lands on Ceres → claim, then hand over the bridge.
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-claim").click();
	await expect(page.getByTestId("cta")).toContainText("END TURN");
	await page.getByTestId("cta").click();

	// The AI Pilot holds the bridge: controls lock and the deck announces it.
	await expect(page.getByTestId("deck-status")).toContainText("AI PILOT");
	await expect(page.getByTestId("ai-pilot-badge")).toBeVisible();
	await expect(page.getByTestId("cta")).toBeDisabled();
	await expect(page.getByTestId("cta")).toContainText("AI PILOT IN COMMAND");

	// The turn completes unattended and the bridge returns to the human seat.
	await expect(page.getByTestId("active-commander")).toHaveText("VANGUARD-1", {
		timeout: 25_000,
	});
	await expect(page.getByTestId("cta")).toBeEnabled();
	expect(errors).toEqual([]);
});

test("AI Speed toggle persists across reload and resume", async ({ page }) => {
	const errors = await trackErrors(page);
	await launch(page, SEED_GROWTH, true);

	const toggle = page.getByTestId("ai-speed-toggle");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await expect(toggle).toHaveAttribute("data-speed", "normal");

	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await expect(toggle).toHaveAttribute("data-speed", "fast");

	await page.goto("/");
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("ai-speed-toggle")).toHaveAttribute("data-speed", "fast");
	expect(errors).toEqual([]);
});

test("NEW GAME mid-AI-turn cancels cleanly with zero errors", async ({ page }) => {
	const errors = await trackErrors(page);
	// Normal motion keeps three AI turns executing long enough to abort mid-chain.
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-4").click();
	for (const seat of [1, 2, 3]) {
		await page.getByTestId(`seat-${seat}-controller-ai`).click();
	}
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-claim").click();
	await page.getByTestId("cta").click(); // hand over → three AI turns follow
	await expect(page.getByTestId("deck-status")).toContainText("AI PILOT");

	// Abort mid-AI-turn: the controller's timers must die with the match.
	await page.getByTestId("new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	const saved = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
	expect(saved).toBeNull();
	await expect(page.getByTestId("resume-panel")).toHaveCount(0);

	// The app stays fully responsive: a fresh launch works end to end.
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("deck-round")).toContainText("ROUND 01");
	expect(errors).toEqual([]);
});

test("an All-AI spectator match progresses with zero human input", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("seat-0-controller-ai").click();
	await page.getByTestId("seat-1-controller-ai").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Reduced motion collapses the beats to instant stepping — the match still
	// advances round over round with nobody at the bridge. Under instant stepping
	// the round can jump far past 02 between polls, so assert progress by regex.
	await expect(page.getByTestId("deck-round")).toHaveText(/ROUND (0[2-9]|[1-9][0-9]+)/, {
		timeout: 20_000,
	});
	await expect(page.getByTestId("deck-status")).toContainText("AI PILOT");
	// No human bridge ever opens: the primary CTA stays locked.
	await expect(page.getByTestId("cta")).toBeDisabled();
	expect(errors).toEqual([]);
});
