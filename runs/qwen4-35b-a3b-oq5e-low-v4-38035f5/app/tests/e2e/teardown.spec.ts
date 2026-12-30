/**
 * Milestone 8 — resource teardown & churn hardening (docs/9 §2).
 *
 * Proves leak-free resource management across the full app lifecycle: the starfield
 * rAF loop, the visibilitychange listener, and the lazily-built AudioContext are
 * instrumented in-page (addInitScript, before app load), then churned — roll →
 * decision prompts → graphics/mute toggles → NEW GAME reset → relaunch → a
 * mid-AI-turn abort — and every counter must return to its resting state with zero
 * pageerror/console.error events. Runs at both desktop and mobile viewports.
 */
import { expect, type Page, test } from "@playwright/test";
import { drainAuction } from "./auction-helpers";

/** In-page instrumentation (plain JS string — runs before any app module).
 * Tracks: AudioContext constructions, in-flight rAF callbacks, and
 * visibilitychange listener add/remove balance. */
const INSTRUMENT = `
	(() => {
		const stats = { audioCtx: 0, rafPending: 0, visAdd: 0, visRemove: 0 };
		Object.defineProperty(window, "__teardown", { value: stats, configurable: true });
		const Counted = (Base) =>
			class extends Base {
				constructor(...args) {
					super(...args);
					stats.audioCtx += 1;
				}
			};
		if (window.AudioContext) window.AudioContext = Counted(window.AudioContext);
		if (window.webkitAudioContext) {
			window.webkitAudioContext = Counted(window.webkitAudioContext);
		}
		const raf = window.requestAnimationFrame.bind(window);
		const caf = window.cancelAnimationFrame.bind(window);
		const pending = new Set();
		window.requestAnimationFrame = (cb) => {
			const id = raf((t) => {
				pending.delete(id);
				cb(t);
			});
			pending.add(id);
			return id;
		};
		window.cancelAnimationFrame = (id) => {
			pending.delete(id);
			return caf(id);
		};
		Object.defineProperty(stats, "rafPending", { get: () => pending.size });
		const add = Document.prototype.addEventListener;
		const remove = Document.prototype.removeEventListener;
		Document.prototype.addEventListener = function (type, ...rest) {
			if (type === "visibilitychange") stats.visAdd += 1;
			return add.call(this, type, ...rest);
		};
		Document.prototype.removeEventListener = function (type, ...rest) {
			if (type === "visibilitychange") stats.visRemove += 1;
			return remove.call(this, type, ...rest);
		};
	})();
`;

interface TeardownStats {
	readonly audioCtx: number;
	readonly rafPending: number;
	readonly visAdd: number;
	readonly visRemove: number;
}

declare global {
	interface Window {
		__teardown: TeardownStats;
	}
}

async function stats(page: Page): Promise<TeardownStats> {
	return page.evaluate(() => window.__teardown);
}

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Roll once, let the flight choreography settle, and resolve whatever prompt
 * follows (seed 20 → Ceres buy prompt → decline → orbital auction). Mirrors the
 * movement.spec decision-gate pattern. */
async function rollAndResolve(page: Page): Promise<void> {
	await page.getByTestId("cta").click();
	await expect(page.locator("[data-testid='board'][data-settled='true']")).toBeVisible({
		timeout: 10_000,
	});
	await drainAuction(page);
	const dialog = page.getByTestId("action-dialog");
	if (await dialog.isVisible().catch(() => false)) {
		await page.getByTestId("dialog-pass").click();
		await drainAuction(page);
	}
	const cardDialog = page.getByTestId("card-dialog");
	if (await cardDialog.isVisible().catch(() => false)) {
		await page.getByTestId("dialog-card-ack").click();
	}
}

test("full lifecycle churn leaves no orphaned AudioContext, rAF loop, or listener", async ({
	page,
}) => {
	const errors = await trackErrors(page);
	await page.addInitScript(INSTRUMENT);
	await page.goto("/?seed=20");
	await page.getByTestId("crew-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// Roll + resolve: the first cue builds the single AudioContext (sound on).
	await rollAndResolve(page);
	await expect.poll(async () => (await stats(page)).audioCtx).toBe(1);

	// Graphics toggles: the starfield mounts/unmounts with Enhanced Visuals —
	// every unmount must drain the rAF loop and drop the visibilitychange listener.
	// Normalize to Enhanced first (capability detection varies by environment).
	const gfx = page.getByTestId("graphics-toggle");
	if ((await page.getAttribute("[data-testid='board']", "data-graphics")) !== "enhanced") {
		await gfx.click();
		await expect(page.locator("[data-testid='board']")).toHaveAttribute(
			"data-graphics",
			"enhanced",
		);
	}
	await gfx.click(); // → Classic (backdrop unmounts)
	await expect
		.poll(async () => (await stats(page)).rafPending, { timeout: 5_000 })
		.toBeLessThanOrEqual(1);
	await gfx.click(); // → Enhanced (backdrop remounts)
	await expect
		.poll(async () => (await stats(page)).rafPending, { timeout: 5_000 })
		.toBeGreaterThan(0);
	await gfx.click(); // → Classic again (final resting state)
	await expect
		.poll(async () => (await stats(page)).rafPending, { timeout: 5_000 })
		.toBeLessThanOrEqual(1);

	// Mute toggles never rebuild the context (the synth no-ops while muted).
	const mute = page.getByTestId("mute-toggle");
	await mute.click();
	await mute.click();
	expect((await stats(page)).audioCtx).toBe(1);

	// NEW GAME reset: board unmounts — the visibilitychange balance returns to zero.
	await page.getByTestId("new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	const reset = await stats(page);
	expect(reset.visRemove).toBeGreaterThanOrEqual(reset.visAdd);
	expect(reset.rafPending).toBeLessThanOrEqual(1);
	expect(reset.audioCtx).toBe(1);

	// Relaunch and roll again: the singleton context is reused (still exactly one).
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await rollAndResolve(page);
	expect((await stats(page)).audioCtx).toBe(1);

	expect(errors).toEqual([]);
});

test("mid-AI-turn NEW GAME aborts cleanly (no orphan beats, zero errors)", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.addInitScript(INSTRUMENT);
	await page.goto("/?seed=20");
	await page.getByTestId("crew-2").click();
	await page.getByTestId("seat-0-controller-ai").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	// The AI Pilot takes the bridge; abort mid-turn before any beat completes.
	await expect(page.getByTestId("cta")).toHaveText(/AI PILOT IN COMMAND|ROLL DICE|END TURN/);
	await page.getByTestId("new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("board")).toBeHidden();

	// A fresh launch still works after the abort (controller + choreography reset).
	await page.getByTestId("crew-2").click();
	await page.getByTestId("seat-0-controller-human").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("cta")).toBeEnabled();

	const final = await stats(page);
	expect(final.rafPending).toBeLessThanOrEqual(1);
	expect(errors).toEqual([]);
});
