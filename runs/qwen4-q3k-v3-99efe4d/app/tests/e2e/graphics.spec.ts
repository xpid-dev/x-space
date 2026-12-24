import { expect, type Page, test } from "@playwright/test";
import { endTurn, expectCredits, token, trackErrors } from "./helpers";

/**
 * Milestone 5 Enhanced Graphics E2E — runs at desktop and mobile viewports.
 *
 * Determinism seams (no sleeps, no timing-based sampling):
 *  - capability defaults are pinned with an init script that overrides
 *    `navigator.hardwareConcurrency` (and optionally stubs WebGL away);
 *  - `prefers-reduced-motion` is emulated via Playwright's media emulation,
 *    with a stored Enhanced preference pre-seeded to prove the override;
 *  - the backdrop's rAF loop is observed through an init-script probe that
 *    tags each frame callback (`__xspaceStarfield`) and counts live handles —
 *    cancellation is synchronous, so probes are exact;
 *  - movement/effects assert settled DOM seams: token `data-step-path` /
 *    `data-warp`, fx-layer `data-fx` / `data-fx-amount`, and the transient
 *    effect elements (web-first assertions retry until the effect flush).
 *
 * Dice scripts are consumed two faces per roll in turn order; `?cards=`
 * forces inert Quiet Skies draws for filler laps over space 4.
 */

declare global {
	interface Window {
		__rafProbe?: () => { pending: number; starfield: number };
		__setVisibility?: (hidden: boolean) => void;
	}
}

/** Inert card draws for filler laps over space 4 (Cosmic Anomaly). */
const QUIET = "quiet-skies,quiet-skies,quiet-skies,quiet-skies";

/**
 * Init script: wraps rAF with a live-handle probe (starfield frames are tagged
 * by the component), adds a visibility override for the pause test, and pins
 * the capability environment. `cores` < 4 plus `stubWebgl` reproduces a
 * low-power device that must default to Classic HUD.
 */
function capabilityScript(cores: number, stubWebgl = false): string {
	return `
		(() => {
			Object.defineProperty(navigator, "hardwareConcurrency", {
				configurable: true,
				get: () => ${cores},
			});
			${
				stubWebgl
					? `const nativeGetContext = HTMLCanvasElement.prototype.getContext;
					HTMLCanvasElement.prototype.getContext = function (type, ...args) {
						if (type === "webgl" || type === "experimental-webgl") return null;
						return nativeGetContext.apply(this, [type, ...args]);
					};`
					: ""
			}
			const pending = new Map();
			const nativeRaf = window.requestAnimationFrame.bind(window);
			const nativeCancel = window.cancelAnimationFrame.bind(window);
			window.requestAnimationFrame = (cb) => {
				const id = nativeRaf((t) => {
					pending.delete(id);
					cb(t);
				});
				pending.set(id, cb);
				return id;
			};
			window.cancelAnimationFrame = (id) => {
				pending.delete(id);
				return nativeCancel(id);
			};
			window.__rafProbe = () => ({
				pending: pending.size,
				starfield: [...pending.values()].filter((cb) => cb.__xspaceStarfield === true).length,
			});
			window.__setVisibility = (hidden) => {
				Object.defineProperty(document, "hidden", {
					configurable: true,
					get: () => hidden,
				});
				Object.defineProperty(document, "visibilityState", {
					configurable: true,
					get: () => (hidden ? "hidden" : "visible"),
				});
				document.dispatchEvent(new Event("visibilitychange"));
			};
		})();
	`;
}

async function launch(page: Page): Promise<void> {
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

async function roll(page: Page): Promise<void> {
	await page.getByTestId("roll").click();
}

function toggleGraphics(page: Page) {
	return page.getByTestId("graphics-toggle");
}

async function probe(page: Page): Promise<{ pending: number; starfield: number }> {
	return page.evaluate(() => {
		const probe = window.__rafProbe;
		return probe === undefined ? { pending: -1, starfield: -1 } : probe();
	});
}

const board = (page: Page) => page.getByTestId("board");
const starfield = (page: Page) => page.getByTestId("starfield");
const fxLayer = (page: Page) => page.getByTestId("fx-layer");

test("a capable device defaults to Enhanced Visuals", async ({ page }) => {
	const errors = trackErrors(page);
	await page.addInitScript(capabilityScript(8));
	await page.goto(`/?dice=6,6,2,2&cards=${QUIET}`);
	await launch(page);

	await expect(board(page)).toHaveAttribute("data-graphics", "enhanced");
	await expect(board(page)).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(starfield(page)).toBeVisible();
	await expect(fxLayer(page)).toBeVisible();
	await expect(toggleGraphics(page)).toHaveAttribute("aria-pressed", "true");
	await expect(toggleGraphics(page)).toBeEnabled();
	expect(errors).toEqual([]);
});

test("a low-core device without WebGL defaults to Classic HUD and keeps the baseline move", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.addInitScript(capabilityScript(2, true));
	await page.goto(`/?dice=6,6,2,2&cards=${QUIET}`);
	await launch(page);

	await expect(board(page)).toHaveAttribute("data-graphics", "classic");
	await expect(starfield(page)).toHaveCount(0);
	await expect(fxLayer(page)).toHaveCount(0);
	await expect(toggleGraphics(page)).toHaveAttribute("aria-pressed", "false");
	await expect(toggleGraphics(page)).toBeEnabled();

	// Classic HUD: the baseline animation path — no stepping seam, no effects,
	// and the token still settles on its rolled space (12 = Jupiter).
	await roll(page);
	await expect(token(page, 0)).toHaveAttribute("data-space", "12");
	await expect(token(page, 0)).toHaveAttribute("data-step-path", "");
	await expect(board(page)).toHaveAttribute("data-animating", "false");
	await endTurn(page);
	expect(errors).toEqual([]);
});

test("prefers-reduced-motion locks Classic HUD over a stored Enhanced preference", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.addInitScript(
		`${capabilityScript(8)}
		 localStorage.setItem("x-space/graphics/v1", "enhanced");`,
	);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?dice=6,6,2,2&cards=${QUIET}`);
	await launch(page);

	// The user's choice survives underneath (data-graphics-mode), but the
	// effective mode collapses to Classic and the toggle explains the lock.
	await expect(board(page)).toHaveAttribute("data-graphics", "classic");
	await expect(board(page)).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(starfield(page)).toHaveCount(0);
	await expect(fxLayer(page)).toHaveCount(0);
	await expect(toggleGraphics(page)).toBeDisabled();
	await expect(toggleGraphics(page)).toHaveAttribute("aria-label", /reduced motion/i);

	await roll(page);
	await expect(token(page, 0)).toHaveAttribute("data-space", "12");
	await expect(token(page, 0)).toHaveAttribute("data-step-path", "");
	await expect(board(page)).toHaveAttribute("data-animating", "false");
	await endTurn(page);
	expect(errors).toEqual([]);
});

test("mid-game toggle swaps layers without touching the match, and persists across reload", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.addInitScript(capabilityScript(2, true)); // Classic default
	const qs = new URLSearchParams({
		dice: "6,6,2,2",
		cards: QUIET,
		setup: JSON.stringify({ positions: [16, 0] }),
	});
	await page.goto(`/?${qs.toString()}`);
	await launch(page);
	await expect(board(page)).toHaveAttribute("data-graphics", "classic");

	// Switch on Enhanced mid-match — pure view state, match untouched.
	await toggleGraphics(page).click();
	await expect(board(page)).toHaveAttribute("data-graphics", "enhanced");
	await expect(starfield(page)).toBeVisible();
	await expectCredits(page, 0, 1500);
	await expect(page.getByTestId("round")).toHaveText("Round 1");

	// P0: 16 → (6+6=12) → 28 → Earth. A 12-step enhanced glide (~770ms) plus
	// a flyby badge; toggling back mid-chain must cancel the steps and settle
	// the animation gate exactly once.
	await roll(page);
	await expect(fxLayer(page)).toHaveAttribute("data-fx", "flyby");
	await expect(fxLayer(page)).toHaveAttribute("data-fx-amount", "200");
	await expect(page.locator(".fx-grant")).toHaveText("+200 CR");
	await expectCredits(page, 0, 1700);
	await toggleGraphics(page).click(); // mid-chain → Classic

	await expect(board(page)).toHaveAttribute("data-graphics", "classic");
	await expect(starfield(page)).toHaveCount(0);
	await expect(fxLayer(page)).toHaveCount(0);
	await expect(token(page, 0)).toHaveAttribute("data-space", "0");
	await expect(token(page, 0)).toHaveAttribute("data-credits", "1700");
	await expect(token(page, 0)).toHaveAttribute("data-step-path", "");
	await expect(token(page, 0)).toHaveAttribute("data-warp", "false");
	await expect(board(page)).toHaveAttribute("data-animating", "false");
	await expect(page.getByTestId("activity-log")).toContainText("Mission Grant +200 CR");
	await expect(page.getByTestId("round")).toHaveText("Round 1");

	// Back on Enhanced, then reload: the preference persists and the resumed
	// match keeps the post-toggle state (the toggle never touched the save).
	await toggleGraphics(page).click();
	await expect(starfield(page)).toBeVisible();
	await expectCredits(page, 0, 1700);
	await page.reload();
	await expect(page.getByTestId("resume-panel")).toBeVisible();
	await page.getByTestId("resume").click();
	await expect(board(page)).toBeVisible();
	await expect(board(page)).toHaveAttribute("data-graphics", "enhanced");
	await expect(token(page, 0)).toHaveAttribute("data-space", "0");
	await expectCredits(page, 0, 1700);
	expect(errors).toEqual([]);
});

test("wormhole warp fires the hyperspace streak, never tile-stepping", async ({ page }) => {
	const errors = trackErrors(page);
	await page.addInitScript(capabilityScript(8));
	await page.goto(`/?dice=4,3,2,2&cards=${QUIET}`);
	await launch(page);

	// P0: 0 → (4+3=7) Wormhole Alpha → warp to 21. No Earth crossing → no grant.
	await roll(page);
	await expect(token(page, 0)).toHaveAttribute("data-space", "21");
	await expect(token(page, 0)).toHaveAttribute("data-warp", "true");
	await expect(token(page, 0)).toHaveAttribute("data-step-path", "");
	await expect(fxLayer(page)).toHaveAttribute("data-fx", "warp");
	await expect(fxLayer(page)).toHaveAttribute("data-fx-amount", "");
	await expect(page.locator(".fx-warp")).toBeVisible();
	// Regression guard (warp-streak-wrong-anchor): the streak is anchored at the
	// wormhole the ship ENTERED, so its midpoint sits near the board centre.
	// The wrong-anchor bug drew it from the pre-roll tile, collapsing the
	// "diagonal" onto the right column (midpoint hugging the right edge).
	const streakCenterFrac = await page.evaluate(() => {
		const streak = document.querySelector(".fx-warp");
		const board = document.querySelector('[data-testid="board"]');
		if (streak === null || board === null) return Number.NaN;
		const s = streak.getBoundingClientRect();
		const b = board.getBoundingClientRect();
		return (s.left + s.width / 2 - b.left) / b.width;
	});
	expect(streakCenterFrac).toBeGreaterThan(0.25);
	expect(streakCenterFrac).toBeLessThan(0.75);
	await endTurn(page); // P1 filler: 2,2 → 4 → Quiet Skies → continue
	expect(errors).toEqual([]);
});

test("the Black Hole vortex fires on trap and re-fires on trapped waits — warp guard holds", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.addInitScript(capabilityScript(8));
	const qs = new URLSearchParams({
		dice: "4,3,2,2,2,3",
		cards: QUIET,
		// P0 starts on Wormhole Alpha (traps on the next roll); P1 starts on 24
		// so its filler roll flies over Earth and flips data-fx to "flyby" —
		// making P0's trapped-wait re-fire of "vortex" deterministic to observe.
		setup: JSON.stringify({ positions: [7, 24] }),
	});
	await page.goto(`/?${qs.toString()}`);
	await launch(page);

	// P0: 7 → (4+3) → 14 Black Hole → trapped. Vortex swirls; no warp.
	await roll(page);
	await expect(token(page, 0)).toHaveAttribute("data-space", "14");
	await expect(token(page, 0)).toHaveAttribute("data-trapped", "true");
	await expect(token(page, 0)).toHaveAttribute("data-warp", "false");
	await expect(fxLayer(page)).toHaveAttribute("data-fx", "vortex");
	await expect(page.locator(".fx-vortex")).toBeVisible();
	await endTurn(page); // P0 → P1
	// P1: 24 → (2+2) → Earth flyby → data-fx flips to "flyby".
	await roll(page);
	await expect(fxLayer(page)).toHaveAttribute("data-fx", "flyby");
	await endTurn(page); // P1 → P0

	// P0 trapped wait (2+3, not doubles): the ship holds at 14. The rolled
	// landing differs from the held position (a warped=false-positive in the
	// store), so the warp guard must keep data-warp false — and the vortex
	// re-fires, flipping data-fx back from "flyby" to "vortex".
	await roll(page);
	await expect(token(page, 0)).toHaveAttribute("data-space", "14");
	await expect(token(page, 0)).toHaveAttribute("data-trapped", "true");
	await expect(token(page, 0)).toHaveAttribute("data-warp", "false");
	await expect(token(page, 0)).toHaveAttribute("data-step-path", "");
	await expect(fxLayer(page)).toHaveAttribute("data-fx", "vortex");
	expect(errors).toEqual([]);
});

test("a Wormhole Beta flyby badges the actual grant beside the warp streak", async ({ page }) => {
	const errors = trackErrors(page);
	await page.addInitScript(capabilityScript(8));
	const qs = new URLSearchParams({
		dice: "3,3,2,2",
		cards: QUIET,
		setup: JSON.stringify({ positions: [15, 0] }),
	});
	await page.goto(`/?${qs.toString()}`);
	await launch(page);

	// P0: 15 → (3+3=6) → 21 Wormhole Beta → warp to 7, passing Earth.
	// The badge renders the move's actual grant (never a hard-coded string).
	await roll(page);
	await expect(token(page, 0)).toHaveAttribute("data-space", "7");
	await expect(token(page, 0)).toHaveAttribute("data-warp", "true");
	await expectCredits(page, 0, 1700);
	await expect(fxLayer(page)).toHaveAttribute("data-fx", "warp,flyby");
	await expect(fxLayer(page)).toHaveAttribute("data-fx-amount", "200");
	await expect(page.locator(".fx-grant")).toHaveText("+200 CR");
	// Regression guard (flyby-badge-covers-label): the grant badge floats ABOVE
	// the Earth tile and must never obscure its "Earth (GO)” name. An earlier
	// version anchored at the tile centre and covered the label for most of its
	// 1.5s life.
	const badgeObscuresName = await page.evaluate(() => {
		const badge = document.querySelector(".fx-grant");
		const name = document.querySelector('[data-tile="0"] .tile-name');
		if (badge === null || name === null) return true; // missing element fails safe
		const b = badge.getBoundingClientRect();
		const n = name.getBoundingClientRect();
		return b.left < n.right && b.right > n.left && b.top < n.bottom && b.bottom > n.top;
	});
	expect(badgeObscuresName).toBe(false);
	await endTurn(page); // P1 filler: 2,2 → 4 → Quiet Skies → continue
	expect(errors).toEqual([]);
});

test("the backdrop pauses on hide and tears down every frame on toggle-off and quit", async ({
	page,
}) => {
	const errors = trackErrors(page);
	await page.addInitScript(capabilityScript(8));
	const qs = new URLSearchParams({
		dice: "1,1,2,2",
		cards: QUIET,
		setup: JSON.stringify({ positions: [26, 0] }),
	});
	await page.goto(`/?${qs.toString()}`);
	await launch(page);
	await expect(starfield(page)).toBeVisible();

	// The loop runs while visible.
	await roll(page); // P0: 26 → (1+1) → Earth, clean landing (no dialog)
	expect((await probe(page)).starfield).toBeGreaterThanOrEqual(1);

	// Hidden tab: the loop pauses (handle cancelled, not just throttled).
	await page.evaluate(() => window.__setVisibility?.(true));
	expect((await probe(page)).starfield).toBe(0);

	// Visible again: the loop resumes.
	await page.evaluate(() => window.__setVisibility?.(false));
	expect((await probe(page)).starfield).toBeGreaterThanOrEqual(1);

	// Toggle off: the canvas unmounts and zero backdrop frames stay live.
	await toggleGraphics(page).click();
	await expect(starfield(page)).toHaveCount(0);
	expect((await probe(page)).starfield).toBe(0);

	// Quit to setup: still zero loops, no console/page errors anywhere.
	await page.getByTestId("quit").click();
	await expect(page.getByTestId("setup")).toBeVisible();
	expect((await probe(page)).starfield).toBe(0);
	expect(errors).toEqual([]);
});
