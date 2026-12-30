/**
 * Milestone 5 — Optional Enhanced Graphics E2E
 * (docs/6-milestone-graphics.md acceptance criteria).
 *
 * Covers: capability-driven defaults under `prefers-reduced-motion` (forced
 * Classic, Enhanced inert), seamless mid-game Graphics Mode toggling without
 * any state/save loss, persisted preference across reload + resume, clean
 * rAF teardown (a patched requestAnimationFrame/cancelAnimationFrame counter —
 * never Math.random — proves zero leaked animation loops after repeated
 * toggles and New Game), and the Enhanced wormhole set-pieces (M5 REV-1/REV-2:
 * the warp streak across the board axis + the unclipped .tile-fx overlay).
 * Seed 20 pins P0's first roll onto Ceres (buy prompt) so the mid-game flow is
 * deterministic; seed 2 pins the first roll onto Wormhole Alpha (warp beat).
 */
import { expect, type Page, test } from "@playwright/test";
import { SAVE_KEY } from "../../src/lib/stores/persistence";
import { drainAuction } from "./auction-helpers";

const SEED_GROWTH = 20;
const GRAPHICS_KEY = "x-space.graphics.v1";

async function launch(page: Page, reduced: boolean): Promise<void> {
	if (reduced) {
		await page.emulateMedia({ reducedMotion: "reduce" });
	}
	await page.goto(`/?seed=${SEED_GROWTH}`);
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") {
			errors.push(msg.text());
		}
	});
	return errors;
}

/** Click the toggle until the *effective* mode matches (reduced motion forces classic). */
async function setEffectiveMode(page: Page, enhanced: boolean): Promise<void> {
	const toggle = page.getByTestId("graphics-toggle");
	for (let attempt = 0; attempt < 2; attempt += 1) {
		const isEnhanced = (await toggle.getAttribute("aria-pressed")) === "true";
		if (isEnhanced === enhanced) {
			return;
		}
		await toggle.click();
	}
}

async function savePayload(page: Page): Promise<string | null> {
	return page.evaluate((key) => window.localStorage.getItem(key), SAVE_KEY);
}

/** Patch rAF/cancelAnimationFrame with a precise pending-frame counter (id-tracked). */
async function stubRafCounter(page: Page): Promise<void> {
	await page.addInitScript(() => {
		const w = window as unknown as Record<string, unknown>;
		const original = window.requestAnimationFrame.bind(window);
		const originalCancel = window.cancelAnimationFrame.bind(window);
		let pending = 0;
		const handles = new Map<number, FrameRequestCallback>();
		let nextId = 1;
		window.requestAnimationFrame = (callback: FrameRequestCallback): number => {
			const id = nextId;
			nextId += 1;
			pending += 1;
			handles.set(id, callback);
			original((time: number) => {
				handles.delete(id);
				pending -= 1;
				callback(time);
			});
			return id;
		};
		window.cancelAnimationFrame = (id: number): void => {
			if (handles.has(id)) {
				handles.delete(id);
				pending -= 1;
				originalCancel(id);
			}
		};
		Object.defineProperty(w, "__rafPending", { get: () => pending });
	});
}

async function rafPending(page: Page): Promise<number> {
	return page.evaluate(() => {
		const w = window as unknown as { __rafPending?: number };
		return w.__rafPending ?? -1;
	});
}

test("reduced motion forces Classic HUD and keeps Enhanced inert", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, true);

	const toggle = page.getByTestId("graphics-toggle");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await expect(toggle).toHaveAttribute("data-effective", "classic");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await expect(page.getByTestId("board")).toHaveAttribute("data-graphics", "classic");

	// The toggle stays usable but Enhanced never takes effect under reduced motion.
	await toggle.click();
	await expect(toggle).toHaveAttribute("data-mode", "enhanced");
	await expect(toggle).toHaveAttribute("data-forced", "true");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);

	// A seeded roll still settles and opens its prompt (motion collapsed to 0ms).
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-pass").click();
	await drainAuction(page);
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	expect(errors).toEqual([]);
});

test("mid-game Graphics Mode toggling swaps visuals without touching state", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, false);

	// Enhanced: canvas backdrop mounts and the board flags the mode.
	await setEffectiveMode(page, true);
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveAttribute("data-graphics", "enhanced");
	expect(await page.evaluate((key) => window.localStorage.getItem(key), GRAPHICS_KEY)).toBe(
		"enhanced",
	);

	// Play a seeded turn (P0 → Ceres buy prompt), clear it, then toggle back.
	await page.getByTestId("cta").click();
	await expect(page.getByTestId("action-dialog")).toBeVisible();
	await page.getByTestId("dialog-pass").click();
	await drainAuction(page);
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");

	// Snapshot the settled match state, then toggle back to Classic.
	const before = await savePayload(page);
	const commander = await page.getByTestId("active-commander").textContent();
	const credits = await page.getByTestId("active-credits").textContent();
	const round = await page.getByTestId("deck-round").textContent();

	await setEffectiveMode(page, false);
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await expect(page.getByTestId("board")).toHaveAttribute("data-graphics", "classic");
	expect(await page.evaluate((key) => window.localStorage.getItem(key), GRAPHICS_KEY)).toBe(
		"classic",
	);

	// Zero state loss: identical save payload, round, commander, and credits.
	expect(await savePayload(page)).toBe(before);
	await expect(page.getByTestId("active-commander")).toHaveText(commander ?? "");
	await expect(page.getByTestId("active-credits")).toHaveText(credits ?? "");
	await expect(page.getByTestId("deck-round")).toHaveText(round ?? "");
	expect(errors).toEqual([]);
});

test("the graphics preference persists across reload and resume", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, false);

	await setEffectiveMode(page, true);
	await expect(page.getByTestId("space-backdrop")).toBeVisible();

	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect(errors).toEqual([]);
});

test("repeated toggles and New Game leak no requestAnimationFrame loops", async ({ page }) => {
	const errors = await collectErrors(page);
	await stubRafCounter(page);
	await launch(page, false);

	// Force Classic first (capability detection may default to Enhanced when WebGL
	// is available) and capture the true zero-backdrop baseline.
	await setEffectiveMode(page, false);
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	const baseline = await rafPending(page);
	expect(baseline).toBeGreaterThanOrEqual(0);

	// Enhanced runs exactly the backdrop loop; toggling off must return to baseline.
	for (let cycle = 0; cycle < 3; cycle += 1) {
		await setEffectiveMode(page, true);
		await expect(page.getByTestId("space-backdrop")).toBeVisible();
		await expect
			.poll(async () => await rafPending(page), { timeout: 2000 })
			.toBeGreaterThan(baseline);
		await setEffectiveMode(page, false);
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		await expect
			.poll(async () => await rafPending(page), { timeout: 2000 })
			.toBeLessThanOrEqual(baseline);
	}

	// New Game unmounts the board entirely — still zero leaked frames.
	await page.getByTestId("new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect
		.poll(async () => await rafPending(page), { timeout: 2000 })
		.toBeLessThanOrEqual(baseline);
	expect(errors).toEqual([]);
});

test("enhanced warp set-pieces render unclipped and never intercept pointer events", async ({
	page,
}) => {
	// M5 REV-1/REV-2 regression (docs/6-milestone-graphics.md §3): seed 2 → P0 rolls
	// 7 → lands on Wormhole Alpha and warps to Beta (21), so the wormhole beat is
	// deterministic. Full motion (no reduced-motion emulation) keeps the beats alive.
	// Full-motion choreography is the most load-sensitive suite in the run — headroom
	// against the 30s default under parallel-worker CPU contention.
	test.setTimeout(60_000);
	const errors = await collectErrors(page);
	await page.goto("/?seed=2");
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await setEffectiveMode(page, true);
	await expect(page.getByTestId("board")).toHaveAttribute("data-graphics", "enhanced");

	// REV-2: every Enhanced tile carries the dedicated set-piece overlay — the
	// unclipped sibling the outward-painting effects (shockwave, orbital ring) need.
	await expect(page.getByTestId("tile-fx")).toHaveCount(28);

	// The streak is a ~420ms transient — external polling can miss it entirely under
	// CPU load (the turn completes while the element flickers by). Record its first
	// appearance + geometry from INSIDE the page: MutationObserver callbacks are
	// microtask-scheduled, so they fire between the insert and the later removal
	// even when rendering is starved.
	interface StreakLog {
		seen: boolean;
		width: number;
	}
	await page.evaluate(() => {
		const log = { seen: false, width: 0 };
		(window as unknown as { __streakLog: unknown }).__streakLog = log;
		new MutationObserver(() => {
			const entry = (window as unknown as { __streakLog: StreakLog }).__streakLog;
			if (entry.seen) {
				return;
			}
			const streak = document.querySelector('[data-testid="warp-streak"]');
			if (!(streak instanceof HTMLElement)) {
				return;
			}
			entry.seen = true;
			entry.width = streak.getBoundingClientRect().width;
		}).observe(document.body, { childList: true, subtree: true });
	});

	await page.getByTestId("cta").click();
	// REV-1: the violet-cyan warp streak renders across the board axis for the
	// choreographer's streak beat (420ms Enhanced), while both wormhole tiles light
	// their portal FX for the whole special beat (~900ms).
	await expect(page.locator(".tile-fx.fx-portal")).toHaveCount(2, { timeout: 8_000 });
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
		timeout: 20_000,
	});
	const streakLog = await page.evaluate(
		() => (window as unknown as { __streakLog?: StreakLog }).__streakLog ?? null,
	);
	expect(streakLog?.seen, "warp streak never rendered during the warp beat").toBe(true);
	expect(
		streakLog !== null && streakLog.width > 0,
		"warp streak rendered with zero length — it must span the board axis",
	).toBe(true);

	// REV-2: no clipping ancestor between the FX overlay and the board frame — the
	// tile root's overflow:hidden no longer truncates the set-pieces 100%.
	const clip = await page.evaluate(() => {
		const fx = document.querySelector('[data-testid="tile-fx"]');
		if (!(fx instanceof HTMLElement)) {
			return "missing";
		}
		let node: HTMLElement | null = fx.parentElement;
		while (node && !node.classList.contains("board-root")) {
			if (getComputedStyle(node).overflow !== "visible") {
				return `clipped by ${node.className}`;
			}
			node = node.parentElement;
		}
		return "clear";
	});
	expect(clip).toBe("clear");

	// The overlay is click-through: tiles stay hit-testable (RFC invariant).
	const hit = await page.evaluate(() => {
		const target = document.querySelector('[data-testid="tile-hit-3"]');
		if (!(target instanceof HTMLElement)) {
			return "missing";
		}
		const rect = target.getBoundingClientRect();
		const el = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
		return el === target ? "clear" : "blocked";
	});
	expect(hit).toBe("clear");
	expect(errors).toEqual([]);
});
