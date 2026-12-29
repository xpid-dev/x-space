import { expect, test } from "@playwright/test";
import {
	bootWithGraphics,
	creditsOf,
	graphicsDiagnostics,
	graphicsMode,
	lastEpisode,
	queueDice,
	roll,
	rollSettled,
	seamState,
	setNextCardDraws,
	setPosition,
	settleEpisode,
	startMatch,
	takeTurn,
	token,
	trackErrors,
} from "./helpers";

/**
 * Milestone 5 — Enhanced Graphics (docs/6-milestone-graphics.md).
 *
 * Determinism: every test seeds its starting mode through the prefs record
 * (bootWithGraphics) instead of trusting the CI machine's capability probe,
 * and asserts settled state / seam-recorded episodes — never wall-clock.
 */

const backdrop = (page: import("@playwright/test").Page) =>
	page.locator("[data-testid='space-backdrop']");
const graphicsToggle = (page: import("@playwright/test").Page) =>
	page.locator("[data-testid='graphics-toggle']");

test.describe("graphics mode", () => {
	test("a seeded Classic boot renders no canvas and starts unpressed", async ({ page }) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "classic");
		await startMatch(page, 2);

		expect(await graphicsMode(page)).toBe("classic");
		await expect(backdrop(page)).toHaveCount(0);
		await expect(graphicsToggle(page)).toHaveAttribute("aria-pressed", "false");
		await expect(page.locator(".token-layer")).not.toHaveClass(/token-layer--enhanced/);
		expect(errors).toEqual([]);
	});

	test("toggling mid-game switches modes without losing game state", async ({ page }) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "classic");
		await startMatch(page, 2);
		await queueDice(page, [[2, 1]]); // p1: 0 → 3 (Andromeda galaxy → Pass → auction)
		await takeTurn(page);

		const before = await seamState(page);
		expect(before?.players[0]?.pos).toBe(3);

		await graphicsToggle(page).click();

		// Mode flipped, backdrop mounted, token layer in enhanced mode...
		expect(await graphicsMode(page)).toBe("enhanced");
		await expect(backdrop(page)).toBeVisible();
		await expect(graphicsToggle(page)).toHaveAttribute("aria-pressed", "true");
		await expect(page.locator(".token-layer")).toHaveClass(/token-layer--enhanced/);
		// ...and the game is untouched: same players, credits, positions, decks.
		expect(await seamState(page)).toEqual(before);

		// Gameplay continues seamlessly in Enhanced mode.
		await queueDice(page, [[1, 2]]); // p2: 0 → 3
		await roll(page);
		await expect(token(page, "p2")).toHaveAttribute("data-space", "3");
		const after = await seamState(page);
		expect(after?.players[1]?.pos).toBe(3);
		expect(after?.players[0]?.credits).toBe(before?.players[0]?.credits);
		expect(errors).toEqual([]);
	});

	test("reduced motion forces Classic, disables the toggle, and re-enables live", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		// Seed Enhanced, then let the OS preference override it.
		await page.emulateMedia({ reducedMotion: "reduce" });
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);

		expect(await graphicsMode(page)).toBe("classic");
		await expect(graphicsToggle(page)).toBeDisabled();
		await expect(backdrop(page)).toHaveCount(0);

		// The Classic baseline still moves instantly (existing M1 contract).
		await queueDice(page, [[2, 3]]);
		await roll(page);
		await expect(token(page, "p1")).toHaveAttribute("data-space", "5");
		const duration = await token(page, "p1").evaluate(
			(el) => getComputedStyle(el).transitionDuration,
		);
		expect(duration).toBe("0s");

		// OS flips back: Enhanced returns without a reload or a click, and the
		// seeded preference was never clobbered.
		await page.emulateMedia({ reducedMotion: null });
		await expect(backdrop(page)).toBeVisible();
		await expect.poll(async () => graphicsMode(page)).toBe("enhanced");
		await expect(graphicsToggle(page)).toHaveAttribute("aria-pressed", "true");
		expect(errors).toEqual([]);
	});

	test("repeated toggles tear down cleanly: one canvas, balanced loops, no errors", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);
		await expect.poll(async () => (await graphicsDiagnostics(page))?.loops).toBe(1);

		for (let i = 0; i < 3; i += 1) {
			await graphicsToggle(page).click(); // → Classic
			await expect(backdrop(page)).toHaveCount(0);
			await expect.poll(async () => (await graphicsDiagnostics(page))?.loops).toBe(0);
			await graphicsToggle(page).click(); // → Enhanced
			await expect(backdrop(page)).toHaveCount(1);
			await expect.poll(async () => (await graphicsDiagnostics(page))?.loops).toBe(1);
		}

		// A turn still plays correctly after all the toggling.
		await setPosition(page, "p1", 2); // deterministic landing on a card space
		await queueDice(page, [[1, 1]]); // p1: 2 → 4 (Cosmic Anomaly)
		await setNextCardDraws(page, "anomaly", ["anomaly-stellar-nursery"]); // grant 50, no move
		await roll(page);
		await expect(token(page, "p1")).toHaveAttribute("data-space", "4");
		expect(await creditsOf(page, "p1")).toBe(1550);
		expect(errors).toEqual([]);
	});

	test("the backdrop rAF loop pauses on visibilitychange and resumes on visible", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);
		await expect(backdrop(page)).toBeVisible();

		// Stub document.hidden and fire the event the component listens for.
		await page.evaluate(() => {
			Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
			document.dispatchEvent(new Event("visibilitychange"));
		});
		await expect.poll(async () => (await graphicsDiagnostics(page))?.paused).toBe(true);

		await page.evaluate(() => {
			Reflect.deleteProperty(document, "hidden");
			document.dispatchEvent(new Event("visibilitychange"));
		});
		await expect.poll(async () => (await graphicsDiagnostics(page))?.paused).toBe(false);
		expect(errors).toEqual([]);
	});
});

test.describe("enhanced effects", () => {
	test("a wormhole landing plays the warp jump and streak", async ({ page }) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);
		await setPosition(page, "p1", 3);
		await queueDice(page, [[2, 2]]); // 3 → 7 (Wormhole Alpha) → warp to 21

		await rollSettled(page);

		const ep = await lastEpisode(page);
		expect(ep?.playerId).toBe("p1");
		expect(ep?.moves).toContainEqual(expect.objectContaining({ kind: "warp", from: 7, to: 21 }));
		expect(ep?.cues).toContainEqual(
			expect.objectContaining({ kind: "warp-streak", from: 7, to: 21 }),
		);
		await expect(token(page, "p1")).toHaveAttribute("data-space", "21");
		await expect(page.locator(".fx-warp")).toHaveCount(1);
		expect(errors).toEqual([]);
	});

	test("a Black Hole trap plays the vortex pull", async ({ page }) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);
		await setPosition(page, "p1", 12);
		await queueDice(page, [[1, 1]]); // 12 → 14 (Black Hole)

		await rollSettled(page);

		const ep = await lastEpisode(page);
		expect(ep?.cues).toContainEqual(expect.objectContaining({ kind: "vortex", at: 14 }));
		await expect(token(page, "p1")).toHaveAttribute("data-space", "14");
		await expect(token(page, "p1")).toHaveAttribute("data-trapped", "true");
		await expect(page.locator(".fx-vortex")).toHaveCount(1);
		expect(errors).toEqual([]);
	});

	test("an Earth flyby floats the +200 CR badge and pays the grant", async ({ page }) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);
		await setPosition(page, "p1", 26);
		await queueDice(page, [[1, 1]]); // 26 → 0 (Earth, wrapping) → +200

		await rollSettled(page);

		const ep = await lastEpisode(page);
		expect(ep?.cues).toContainEqual(
			expect.objectContaining({ kind: "grant-badge", amount: 200, at: 0 }),
		);
		await expect(token(page, "p1")).toHaveAttribute("data-space", "0");
		await expect(page.locator(".fx-badge")).toHaveCount(1);
		await expect(page.locator(".fx-badge")).toHaveText("+200 CR");
		expect(await creditsOf(page, "p1")).toBe(1700);
		expect(errors).toEqual([]);
	});

	test("a card teleport chains into the warp with full episode choreography", async ({ page }) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);
		await setPosition(page, "p1", 16);
		await queueDice(page, [[1, 1]]); // 16 → 18 (Cosmic Anomaly)
		await setNextCardDraws(page, "anomaly", ["anomaly-unstable-rift"]); // move to 7 → warp

		await roll(page); // resolves the card reveal dialog

		const ep = await lastEpisode(page);
		expect(ep?.moves.map((m) => m.kind)).toEqual(["step", "teleport", "warp"]);
		expect(ep?.moves[0]).toMatchObject({ from: 16, to: 18 });
		expect(ep?.moves[1]).toMatchObject({ kind: "teleport", from: 18, to: 7 });
		expect(ep?.moves[2]).toMatchObject({ kind: "warp", from: 7, to: 21 });
		await expect(token(page, "p1")).toHaveAttribute("data-space", "21");
		await expect(page.locator(".fx-warp")).toHaveCount(1);
		expect(errors).toEqual([]);
	});
});

test.describe("token layer integrity", () => {
	test("two ships sharing a space settle at distinct slots: no pinned fill-both keyframe", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);

		// p2 hops to space 5 alone; its episode animates and must fully release.
		await setPosition(page, "p2", 5);
		await settleEpisode(page, "p2");

		// p1 (index 0) then lands on the same space, so p2's slot becomes 1 and
		// its reactive inline placement moves — a finished animation must never
		// keep pinning p2 to the stale slot-0 spot.
		await setPosition(page, "p1", 5);
		await settleEpisode(page, "p1");

		await expect(token(page, "p1")).toHaveAttribute("data-space", "5");
		await expect(token(page, "p2")).toHaveAttribute("data-space", "5");

		const geometry = await page.evaluate(() => {
			const layer = document.querySelector<HTMLElement>(".token-layer");
			if (!layer) return null;
			const rect = layer.getBoundingClientRect();
			const read = (id: string) => {
				const el = document.querySelector<HTMLElement>(`[data-player="${id}"]`);
				if (!el) return null;
				const cs = getComputedStyle(el);
				return {
					// Used (rendered) position vs. the reactive inline slot position.
					computedLeft: parseFloat(cs.left),
					computedTop: parseFloat(cs.top),
					inlineLeft: (parseFloat(el.style.left) / 100) * rect.width,
					inlineTop: (parseFloat(el.style.top) / 100) * rect.height,
				};
			};
			return {
				p1: read("p1"),
				p2: read("p2"),
				// Finished fill-both animations pin their final keyframe forever;
				// a released token leaves no running/finished animation behind.
				lingering: [...document.querySelectorAll(".token")].flatMap((el) =>
					el
						.getAnimations()
						.filter((a) => a.playState === "running" || a.playState === "finished")
						.map((a) => a.playState),
				),
			};
		});
		if (geometry === null) throw new Error("token layer missing");
		const { p1, p2, lingering } = geometry;
		if (p1 === null || p2 === null) throw new Error("token element missing");
		// Each token renders exactly at its settled inline slot (sub-pixel).
		expect(Math.abs(p1.computedLeft - p1.inlineLeft)).toBeLessThan(1);
		expect(Math.abs(p1.computedTop - p1.inlineTop)).toBeLessThan(1);
		expect(Math.abs(p2.computedLeft - p2.inlineLeft)).toBeLessThan(1);
		expect(Math.abs(p2.computedTop - p2.inlineTop)).toBeLessThan(1);
		// Same space, distinct slots: the ships never overlap.
		expect(Math.abs(p1.computedLeft - p2.computedLeft)).toBeGreaterThan(1);
		// Nothing left pinning a token after its episode ended.
		expect(lingering).toEqual([]);
		expect(errors).toEqual([]);
	});

	test("flying ship disc never covers a tile center (PROBE-1)", async ({ page }) => {
		// M8 runtime-probe scenario: Roll Dice on turn 1 in Enhanced mode. The
		// step flight crosses ten tiles while the decorative disc (pointer-events:
		// none, background alpha 0.92) passes over them; a spatial audit that
		// samples mid-move reads any covered tile as occluded — the probe flagged
		// "Wormhole Alpha covered by span" exactly this way. The disc must never
		// cover a tile's center point, at rest or in flight, at any sample time.
		const errors = trackErrors(page);
		await bootWithGraphics(page, "enhanced");
		await startMatch(page, 2);
		await queueDice(page, [[5, 5]]); // 0 → 10: crosses tiles 1–10, corner 7 included
		await page.getByRole("button", { name: "Roll Dice" }).click();

		const flight = await page.evaluate(async () => {
			const centers = [...document.querySelectorAll<HTMLElement>(".tile")].map((el) => {
				const r = el.getBoundingClientRect();
				return {
					space: el.dataset.space ?? "?",
					x: r.left + r.width / 2,
					y: r.top + r.height / 2,
				};
			});
			const disc = document.querySelector<HTMLElement>('[data-player="p1"]');
			if (!disc) throw new Error("p1 token missing");
			const covered: { space: string; t: number }[] = [];
			let moved = 0;
			let prevLeft = disc.getBoundingClientRect().left;
			const deadline = performance.now() + 1600;
			while (performance.now() < deadline) {
				const r = disc.getBoundingClientRect();
				if (Math.abs(r.left - prevLeft) > 1) moved += 1;
				prevLeft = r.left;
				for (const c of centers) {
					if (c.x >= r.left && c.x <= r.right && c.y >= r.top && c.y <= r.bottom) {
						covered.push({ space: c.space, t: Math.round(performance.now()) });
					}
				}
				await new Promise((resolve) => requestAnimationFrame(resolve));
			}
			return { covered, moved };
		});

		// The containment assertion is only meaningful if the flight actually ran.
		expect(flight.moved, "the step flight must move the disc").toBeGreaterThan(5);
		expect(flight.covered).toEqual([]);
		await expect(token(page, "p1")).toHaveAttribute("data-space", "10");
		expect(errors).toEqual([]);
	});
});
