import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 5 — Optional Enhanced Graphics.
 *
 * Covers the Graphics Mode toggle (mid-game, no state loss), the
 * prefers-reduced-motion default, and the animated travel/effects layer
 * (wormhole warp, Earth grant badge, Black Hole vortex) with clean rAF
 * teardown.
 */

const SETUP_SHUFFLE_VALUES = Array(30).fill(0.5);
const dieValue = (die: number) => (die - 1) / 6 + 0.01;

const featureDice = (page: Page, pairs: [number, number][]) =>
	page.addInitScript(
		(values) => {
			let i = 0;
			window.Math.random = () => values[i++ % values.length];
		},
		[...SETUP_SHUFFLE_VALUES, ...pairs.flatMap(([d1, d2]) => [dieValue(d1), dieValue(d2)])],
	);

const collectErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
};

const resolveDialogs = async (page: Page) => {
	const union = page
		.getByTestId("pass-property-button")
		.or(page.getByTestId("skip-upgrade-button"));
	await union
		.first()
		.waitFor({ state: "visible", timeout: 1200 })
		.catch(() => {});
	if (
		await page
			.getByTestId("pass-property-button")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("pass-property-button").click();
		return;
	}
	if (
		await page
			.getByTestId("skip-upgrade-button")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("skip-upgrade-button").click();
	}
};

const roll = async (page: Page) => {
	await page.getByTestId("roll-dice-button").click();
	await resolveDialogs(page);
};

test.describe("graphics toggle & enhanced visuals", () => {
	test("Enhanced Visuals renders the animated backdrop by default on capable devices", async ({
		page,
	}) => {
		const errors = collectErrors(page);

		await page.goto("/");
		// This CI machine reports 5 hardware threads (≥4) and WebGL, so the
		// Enhanced default must be applied with no click.
		await expect(page.getByTestId("space-backdrop")).toBeVisible();
		await expect(page.locator("[data-graphics-mode]")).toHaveAttribute(
			"data-graphics-mode",
			"enhanced",
		);
		expect(errors).toEqual([]);
	});

	test("Graphics Mode toggles mid-game without resetting state", async ({ page }) => {
		const errors = collectErrors(page);
		await featureDice(page, [[6, 1]]);
		await page.goto("/");

		const strip = page.getByTestId("player-strip");
		// Ensure Enhanced mode is on and capture the pre-roll state.
		if (
			(await page.getByTestId("graphics-enhanced-button").getAttribute("aria-pressed")) === "false"
		) {
			await page.getByTestId("graphics-enhanced-button").click();
		}
		await roll(page); // 7 → 21 (wormhole warp)
		const after = await strip.textContent();

		// Toggle Classic — the match must not reset.
		await page.getByTestId("graphics-classic-button").click();
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		expect(await strip.textContent()).toEqual(after);

		// Toggle Enhanced back on — state still untouched.
		await page.getByTestId("graphics-enhanced-button").click();
		await expect(page.getByTestId("space-backdrop")).toBeVisible();
		expect(await strip.textContent()).toEqual(after);

		// The toggle is persisted.
		const stored = await page.evaluate(() =>
			window.localStorage.getItem("space-monopoly-graphics"),
		);
		expect(stored).toBe("enhanced");
		expect(errors).toEqual([]);
	});

	test("Enhanced mode reveals the travel token and wormhole streak on a warp", async ({ page }) => {
		const errors = collectErrors(page);
		await featureDice(page, [[6, 1]]);
		await page.goto("/");

		if (
			(await page.getByTestId("graphics-enhanced-button").getAttribute("aria-pressed")) === "false"
		) {
			await page.getByTestId("graphics-enhanced-button").click();
		}

		await page.getByTestId("roll-dice-button").click();
		// Warp streak and synthetic travel token should appear...
		await expect(page.locator('[data-effect="wormhole"]')).toBeVisible();
		await expect(page.getByTestId("travel-token")).toBeVisible();
		await expect(page.locator("[data-moving-player]").first()).toHaveAttribute(
			"data-moving-player",
			"1",
		);
		// ...and clean up once the animation settles.
		await expect(page.locator('[data-effect="wormhole"]')).toHaveCount(0, { timeout: 5000 });
		await expect(page.getByTestId("travel-token")).toHaveCount(0, { timeout: 5000 });
		await expect(page.locator("[data-moving-player='1']")).toHaveCount(0);

		expect(errors).toEqual([]);
	});

	test("Earth grant badge appears and fades after a warp across Earth", async ({ page }) => {
		const errors = collectErrors(page);
		await featureDice(page, [
			[1, 1],
			[2, 5],
			[6, 6],
		]);
		await page.goto("/");

		if (
			(await page.getByTestId("graphics-enhanced-button").getAttribute("aria-pressed")) === "false"
		) {
			await page.getByTestId("graphics-enhanced-button").click();
		}

		// (1,1) → 2, (2,5) → 9, (6,6) → 21 → warp to 7, crossing Earth.
		await roll(page);
		await roll(page);
		await page.getByTestId("roll-dice-button").click();

		await expect(page.locator('[data-effect="earth-grant"]')).toBeVisible();
		await expect(page.locator('[data-effect="wormhole"]')).toBeVisible();
		await expect(page.locator('[data-effect="earth-grant"]')).toHaveCount(0, { timeout: 5000 });

		expect(errors).toEqual([]);
	});

	test("Black Hole trap flashes a vortex — persistent while trapped", async ({ page }) => {
		const errors = collectErrors(page);
		await featureDice(page, [
			[6, 6],
			[1, 1],
		]);
		await page.goto("/");

		if (
			(await page.getByTestId("graphics-enhanced-button").getAttribute("aria-pressed")) === "false"
		) {
			await page.getByTestId("graphics-enhanced-button").click();
		}

		await roll(page); // 0 → 12
		await page.getByTestId("roll-dice-button").click(); // 12 → 14 (trap)

		await expect(page.getByTestId("pay-fuel-button")).toBeVisible();
		await expect(page.locator('[data-effect="black-hole-vortex"]')).toBeVisible();
		// The persistent vortex keeps glowing while the ship is trapped.
		await expect(page.locator('[data-effect="black-hole-persistent"]')).toBeVisible();
		// The flash cleanses itself.
		await expect(page.locator('[data-effect="black-hole-vortex"]')).toHaveCount(0, {
			timeout: 5000,
		});

		expect(errors).toEqual([]);
	});

	test("rAF loops stop cleanly when enhanced mode is toggled off", async ({ page }) => {
		const errors = collectErrors(page);
		await page.addInitScript(() => {
			interface RafWindow extends Window {
				__rafCalls?: number;
			}
			const w = window as RafWindow;
			w.__rafCalls = 0;
			const original = w.requestAnimationFrame;
			w.requestAnimationFrame = (cb) => {
				w.__rafCalls = (w.__rafCalls ?? 0) + 1;
				return original(cb);
			};
		});

		await page.goto("/");
		if (
			(await page.getByTestId("graphics-enhanced-button").getAttribute("aria-pressed")) === "false"
		) {
			await page.getByTestId("graphics-enhanced-button").click();
		}
		// Let the backdrop loop spin.
		await page.waitForTimeout(500);

		await page.getByTestId("graphics-classic-button").click();
		// After the toggle off, the loop must stop: no further rAF calls.
		await page.waitForTimeout(400);
		const before = await page.evaluate(() => (window as { __rafCalls?: number }).__rafCalls ?? 0);
		await page.waitForTimeout(600);
		const after = await page.evaluate(() => (window as { __rafCalls?: number }).__rafCalls ?? 0);
		// Allow a single stray frame; a leaky loop would add ~60 calls/s.
		expect(after - before).toBeLessThanOrEqual(4);

		expect(errors).toEqual([]);
	});
});

test.describe("prefers-reduced-motion", () => {
	test("defaults to Classic HUD with no backdrop when reduced motion is on", async ({ page }) => {
		const errors = collectErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await page.goto("/");

		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		await expect(page.locator("[data-graphics-mode]")).toHaveAttribute(
			"data-graphics-mode",
			"classic",
		);
		expect(errors).toEqual([]);
	});

	test("even when force-enabled, no heavy animations run under reduced motion", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await featureDice(page, [[6, 6]]);
		await page.goto("/");

		// Force Enhanced mode on — the OS flag must still disable heavy motion.
		await page.getByTestId("graphics-enhanced-button").click();
		await expect(page.locator("[data-motion-ok]")).toHaveAttribute("data-motion-ok", "false");

		// Static backdrop still renders — it is a still image, not an animation.
		await expect(page.getByTestId("space-backdrop")).toBeVisible();

		await page.getByTestId("roll-dice-button").click();
		await resolveDialogs(page);

		// No travel token, no effects under reduced motion.
		await expect(page.getByTestId("travel-token")).toHaveCount(0);
		await expect(
			page.locator(
				'[data-effect="wormhole"], [data-effect="earth-grant"], [data-effect="black-hole-vortex"]',
			),
		).toHaveCount(0);
		await expect(page.locator("[data-moving-player]")).toHaveCount(0);

		expect(errors).toEqual([]);
	});
});
