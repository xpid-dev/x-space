import { expect, type Page, test } from "@playwright/test";
import { boot, seamState, settleAnimations, startMatch, trackErrors } from "./helpers";

/**
 * Milestone 3 Setup screen E2E: crew size, custom names, ship color/icon
 * picks, Fast-Pace Modifier switches (default OFF), and the touch-target
 * floor for the new controls. Runs at desktop AND mobile viewports.
 */

const switches = (page: Page) => [
	page.getByRole("switch", { name: "Quick Start modifier" }),
	page.getByRole("switch", { name: "Turn Limit modifier" }),
	page.getByRole("switch", { name: "Hostile Takeover modifier" }),
];

test.describe("setup", () => {
	test("defaults: 2 pilots, default handles, every modifier off", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);

		await expect(page.getByRole("radio", { name: "2", exact: true })).toHaveAttribute(
			"aria-checked",
			"true",
		);
		await expect(page.getByTestId("setup-pilots").locator("li")).toHaveCount(2);
		await expect(page.getByTestId("setup-name-1")).toHaveValue("Nova");
		await expect(page.getByTestId("setup-name-2")).toHaveValue("Orion");
		for (const sw of switches(page)) {
			await expect(sw).toHaveAttribute("aria-checked", "false");
		}
		expect(errors).toEqual([]);
	});

	test("crew size drives the roster: 3 and 4 pilots", async ({ page }) => {
		await boot(page);
		await page.getByRole("radio", { name: "4", exact: true }).click();
		await expect(page.getByTestId("setup-pilots").locator("li")).toHaveCount(4);
		await expect(page.getByTestId("setup-name-4")).toBeVisible();
		await page.getByRole("radio", { name: "3", exact: true }).click();
		await expect(page.getByTestId("setup-pilots").locator("li")).toHaveCount(3);
		await expect(page.getByTestId("setup-name-4")).toHaveCount(0);
	});

	test("custom names carry into the match", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await page.getByTestId("setup-name-1").fill("Zephyr");
		await page.getByTestId("setup-name-2").fill(""); // empty → default handle
		await startMatch(page, 2);
		await expect(page.locator(".hud-pilot-name")).toHaveText("Zephyr");
		// Empty second slot fell back to its default handle: the match is live.
		await expect(page.getByRole("button", { name: "Roll Dice" })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("color picks swap with the holder; icon picks stick", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		// Player 1 grabs color 2 (held by player 2): the two swap.
		await page.getByRole("button", { name: "Ship color 2 for player 1" }).click();
		await expect(page.getByRole("button", { name: "Ship color 2 for player 1" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await startMatch(page, 2);
		await expect(page.locator(".hud-pilot-dot")).toHaveAttribute("style", /--ship-2/);

		// Back to setup: icon pick + quick start produce a dealt match.
		await page.getByRole("button", { name: "New Match" }).click();
		await page.getByRole("button", { name: "Ship icon 4 for player 1" }).click();
		await expect(page.getByRole("button", { name: "Ship icon 4 for player 1" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await page.getByRole("switch", { name: "Quick Start modifier" }).click();
		await startMatch(page, 2);
		const state = await seamState(page);
		expect(state?.modifiers.quickStart).toBe(true);
		expect(Object.keys(state?.ownership ?? {})).toHaveLength(4); // 2 deals × 2 players
		expect(errors).toEqual([]);
	});

	test("new controls stay touch-friendly (≥44px) at every viewport", async ({ page }) => {
		await boot(page);
		const targets = [
			page.getByRole("button", { name: "Ship color 1 for player 1" }),
			page.getByRole("button", { name: "Ship icon 1 for player 1" }),
			page.getByTestId("setup-name-1"),
			page.getByRole("button", { name: "Start Match" }),
			page.getByRole("button", { name: "How to Play" }),
		];
		for (const target of targets) {
			// Computed style = laid-out size: immune to the entry-animation's
			// transform (boundingBox would catch the scale mid-flight).
			const size = await target.evaluate((el) => {
				const cs = getComputedStyle(el);
				return { w: parseFloat(cs.width), h: parseFloat(cs.height) };
			});
			expect(size.w).toBeGreaterThanOrEqual(44);
			expect(size.h).toBeGreaterThanOrEqual(44);
		}
	});

	test("Start Match stays fully visible at every crew size (QA-1)", async ({ page }) => {
		const errors = trackErrors(page);
		await boot(page);
		await settleAnimations(page);

		// The QA-1 repro viewport (1440x900) plus whatever viewport this test
		// runs at (1280x720 desktop / 390x844 mobile): the primary CTA must
		// never hide below the fold, no matter how many pilots are selected.
		const current = page.viewportSize();
		const viewports = current
			? [current, { width: 1440, height: 900 }]
			: [{ width: 1440, height: 900 }];
		for (const vp of viewports) {
			await page.setViewportSize(vp);
			for (const count of [2, 3, 4]) {
				await page.getByRole("radio", { name: String(count), exact: true }).click();
				await settleAnimations(page); // pilot rows animate in; measure at rest
				for (const testId of ["start-match", "setup-help"]) {
					const btn = page.getByTestId(testId);
					await expect(btn).toBeVisible();
					const box = await btn.boundingBox();
					if (!box) throw new Error(`${testId} has no bounding box`);
					expect(box.y).toBeGreaterThanOrEqual(0);
					expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
				}
			}
		}
		expect(errors).toEqual([]);
	});

	test("seat toggles stay visible and tappable — the dock never shadows a control (QA-2)", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);
		await settleAnimations(page);

		// QA-2: the sticky dock used to pin its Start Match button exactly over
		// seat 2's Human/AI toggle at phone widths — tapping the toggle's
		// expected location started the match instead. The dock is now an
		// in-flow footer below the scroll band: at the default 2 pilots every
		// seat toggle must be fully on screen at rest and hit-testable.
		const vp = page.viewportSize();
		const isPhone = vp !== null && vp.width <= 500;

		const centerHitsItself = async (testId: string): Promise<boolean> =>
			page.getByTestId(testId).evaluate((el) => {
				const b = el.getBoundingClientRect();
				const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
				return hit !== null && (hit === el || el.contains(hit));
			});

		if (isPhone && vp) {
			await page.locator(".setup-scroll").evaluate((el) => el.scrollTo(0, 0));
			for (const seat of ["1", "2"]) {
				const toggle = page.getByTestId(`setup-seat-ai-${seat}`);
				await expect(toggle).toBeVisible();
				const box = await toggle.boundingBox();
				if (!box) throw new Error(`seat ${seat} toggle has no bounding box`);
				expect(box.y).toBeGreaterThanOrEqual(0);
				expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
				expect(await centerHitsItself(`setup-seat-ai-${seat}`)).toBe(true);
			}
		}

		// Tapping each seat's AI toggle must configure the seat — Playwright's
		// click performs the hit-target check, so a dock-shadowed toggle fails
		// here instead of silently firing Start Match. (It auto-scrolls into
		// view on short desktop bands; at phone widths both are at rest.)
		for (const seat of ["1", "2"]) {
			const toggle = page.getByTestId(`setup-seat-ai-${seat}`);
			await toggle.click();
			await expect(toggle).toHaveAttribute("aria-checked", "true");
		}

		// The profile pickers opened for both AI seats — and the match did NOT
		// start: the setup screen is still up.
		await expect(page.getByTestId("setup-profile-conservative-1")).toBeVisible();
		await expect(page.getByTestId("setup-profile-conservative-2")).toBeVisible();
		await expect(page.getByTestId("setup-pilots")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("the fold affordance lights only while content hides below the band fold", async ({
		page,
	}) => {
		const errors = trackErrors(page);
		await boot(page);
		await page.setViewportSize({ width: 390, height: 844 });
		await settleAnimations(page);

		const fold = page.locator(".setup-fold");
		const isLit = (): Promise<boolean> =>
			fold.evaluate((el) => el.classList.contains("setup-fold--on"));

		// The band overflows at phone width (the modifiers sit below the fold):
		// the fade + chevron cue must be lit. Regression pin: the scroll element
		// binding once went missing and the affordance shipped dead.
		expect(await isLit(), "fold lit while content hides below the fold").toBe(true);

		// Scrolled to the bottom, nothing hides anymore → cue dark.
		await page.locator(".setup-scroll").evaluate((el) => el.scrollTo(0, el.scrollHeight));
		await expect.poll(isLit).toBe(false);

		expect(errors).toEqual([]);
	});
});
