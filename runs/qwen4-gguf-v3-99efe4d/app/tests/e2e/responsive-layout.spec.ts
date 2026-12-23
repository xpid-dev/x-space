/**
 * Responsive-layout regression suite (M4 remediation).
 *
 * Locks in the two QA-blocking layout fixes so later milestones cannot
 * reintroduce them:
 *
 *  - QA-2: the turn-handoff banner used to be pinned top-center and covered the
 *    top perimeter tile row at every viewport. It now lives in the board's
 *    empty center void. These tests assert its settled rect never intersects a
 *    tile or a primary button.
 *  - QA-1: on short phone viewports (390×664) the Property Inspector collapsed
 *    to a ~38px sliver and the board squeezed to ~27px rows (clipped labels).
 *    The inspector now floats over the board and the HUD compacts; these tests
 *    assert the panel stays complete, clear of the dock, and that no tile name
 *    clips mid-glyph.
 *  - QA-8: at the mandated 390×844 viewport the inspector was still a flow
 *    child (the QA-1 float was scoped to ≤800px heights), so opening it flexed
 *    the board to its 220px floor and clipped ten tile names. The phone-portrait
 *    board is now a two-row grid with the inspector as a scan card centered in
 *    the empty center void; these tests assert the board geometry and label
 *    legibility survive the panel opening, the panel never covers a tile
 *    (re-click-to-close and scan-switching keep working), and it never reaches
 *    the dock.
 *
 * Every wait is web-first (attached/visible/condition) — no blind sleeps.
 */
import { expect, type Page, test } from "@playwright/test";
import { collectErrors, dropAuctionToUnclaimed, roll, startMatch } from "./support";

type Box = { x: number; y: number; width: number; height: number };

/** Sentinel used only to satisfy the type system after a not.toBeNull guard. */
const ZERO: Box = { x: 0, y: 0, width: 0, height: 0 };

/** True when two axis-aligned rects share positive area. */
function intersects(a: Box, b: Box): boolean {
	return (
		Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0 &&
		Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0
	);
}

/** Reads settled rects for the banner, every tile, and the primary buttons. */
function readBoardGeometry(page: Page) {
	return page.evaluate(() => {
		const box = (el: Element): Box => {
			const r = el.getBoundingClientRect();
			return { x: r.x, y: r.y, width: r.width, height: r.height };
		};
		const bannerEl = document.querySelector(".turn-banner");
		return {
			banner: bannerEl === null ? null : box(bannerEl),
			tiles: Array.from(document.querySelectorAll(".tile"), (el) => box(el)),
			buttons: Array.from(
				document.querySelectorAll('[data-testid="roll-button"],[data-testid="end-turn-button"]'),
				(el) => box(el),
			),
		};
	});
}

test.describe("turn-handoff banner containment (QA-2)", () => {
	test("the handoff banner never covers a board tile or primary button", async ({ page }) => {
		const errors = collectErrors(page);
		await startMatch(page);

		// Force a fresh handoff so the banner is guaranteed to be armed: roll
		// onto Venus (2), pass the buy prompt, end the turn.
		await roll(page, 0, 1, 1, "2");
		await page.getByTestId("pass-button").click();
		// M7: the pass opened an Orbital Auction — drain it so the turn ends.
		await dropAuctionToUnclaimed(page);
		await page.getByTestId("end-turn-button").click();

		const banner = page.getByTestId("turn-banner");
		await expect(banner).toBeAttached();
		// Measure the settled entrance (opacity 1 => transform back at rest),
		// so the assertion reflects the banner's home position, not a mid-flight
		// keyframe offset.
		await page.waitForFunction(() => {
			const el = document.querySelector(".turn-banner");
			return el !== null && getComputedStyle(el).opacity === "1";
		});

		const geo = await readBoardGeometry(page);
		expect(geo.banner, "banner should be present after a handoff").not.toBeNull();
		const b = geo.banner ?? ZERO;
		for (const t of geo.tiles) {
			expect(intersects(b, t), "banner overlaps a board tile").toBe(false);
		}
		for (const btn of geo.buttons) {
			expect(intersects(b, btn), "banner overlaps a primary button").toBe(false);
		}
		expect(errors).toEqual([]);
	});
});

test.describe("short-viewport Property Inspector (QA-1)", () => {
	test("the inspector stays fully usable and labels stay legible at 390x664", async ({ page }) => {
		const errors = collectErrors(page);
		// Realistic short phone: iPhone 13 Safari with browser chrome.
		await page.setViewportSize({ width: 390, height: 664 });
		await startMatch(page);

		// Open the scan on The Moon (27).
		await page.locator('[data-tile-index="27"]').click();
		const inspector = page.getByTestId("tile-inspector");
		await expect(inspector).toBeVisible();
		// Wait for the rise animation to settle before reading geometry.
		await page.waitForFunction(() => {
			const el = document.querySelector(".inspector");
			return el !== null && getComputedStyle(el).opacity === "1";
		});

		const panel = await inspector.boundingBox();
		expect(panel, "inspector should render with a box").not.toBeNull();
		const p = panel ?? ZERO;
		// The regression: the panel used to collapse to a ~38px sliver.
		expect(p.height, "inspector collapsed to a sliver").toBeGreaterThan(180);
		// It must sit fully on-screen.
		expect(p.y).toBeGreaterThanOrEqual(0);
		expect(p.y + p.height).toBeLessThanOrEqual(664);

		// Key content is present and inside the panel (not clipped away).
		await expect(page.getByTestId("inspector-rent-0")).toBeVisible();
		await expect(page.getByTestId("inspector-close")).toBeVisible();
		const close = await page.getByTestId("inspector-close").boundingBox();
		expect(close, "close button should have a box").not.toBeNull();
		const c = close ?? ZERO;
		expect(c.y).toBeGreaterThanOrEqual(p.y - 1);
		expect(c.y + c.height).toBeLessThanOrEqual(p.y + p.height + 1);

		// The floating panel must not cover the dock (primary actions).
		const dock = await page.locator(".board-dock").boundingBox();
		expect(dock, "dock should have a box").not.toBeNull();
		expect(intersects(p, dock ?? ZERO), "inspector covers the HUD dock").toBe(false);
		await expect(page.getByTestId("roll-button")).toBeVisible();

		// No board tile name clips mid-glyph (the board keeps full height).
		const clipped = await page.evaluate(() => {
			const bad: string[] = [];
			for (const el of document.querySelectorAll(".tile-name")) {
				if (el.scrollHeight > el.clientHeight + 1) bad.push(el.textContent?.trim() ?? "");
			}
			return bad;
		});
		expect(clipped, `tile names clipped: ${clipped.join(", ")}`).toEqual([]);
		expect(errors).toEqual([]);
	});
});

test.describe("header toggle touch floor (M5 QA)", () => {
	test("graphics, mute, help, and trade toggles meet the 44px touch floor on coarse pointers", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		// The mandated phone viewport; the regression measured ~30px header
		// toggles under real touch emulation (m3.css bumped .hud-help to 2.75rem
		// but never the M4/M5 toggles).
		await page.setViewportSize({ width: 390, height: 844 });
		await startMatch(page);

		// The floor is a coarse-pointer (touch) requirement — fine-pointer
		// windows legitimately keep the compact 1.9rem buttons.
		const coarse = await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches);
		test.skip(!coarse, "touch floor applies to coarse pointers only");

		for (const testId of ["graphics-toggle", "mute-toggle", "hud-help-button", "trade-button"]) {
			const box = await page.getByTestId(testId).boundingBox();
			expect(box, `${testId} should render with a box`).not.toBeNull();
			const b = box ?? ZERO;
			expect(b.width, `${testId} narrower than the 44px touch floor`).toBeGreaterThanOrEqual(44);
			expect(b.height, `${testId} shorter than the 44px touch floor`).toBeGreaterThanOrEqual(44);
		}
		expect(errors).toEqual([]);
	});
});

test.describe("setup CTA touch floor (M7 QA)", () => {
	test("the 'How to play' CTA meets the 44px touch floor on coarse pointers", async ({ page }) => {
		const errors = collectErrors(page);
		// Pre-existing gap surfaced by the M7 board visual review: the setup
		// "How to play" CTA is a size="lg" button (h-10 = 40px) that never joined
		// the coarse-pointer 44px floor the other setup controls got in m3.css.
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto("/");
		await expect(page.getByTestId("help-button")).toBeVisible();

		const coarse = await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches);
		test.skip(!coarse, "touch floor applies to coarse pointers only");

		const box = await page.getByTestId("help-button").boundingBox();
		expect(box, "help-button should render with a box").not.toBeNull();
		const b = box ?? ZERO;
		expect(b.width, "help-button narrower than the 44px touch floor").toBeGreaterThanOrEqual(44);
		expect(b.height, "help-button shorter than the 44px touch floor").toBeGreaterThanOrEqual(44);
		expect(errors).toEqual([]);
	});
});

test.describe("Mission Control header containment (M7 QA)", () => {
	test("the four-toggle header never overflows the panel at 390px", async ({ page }) => {
		const errors = collectErrors(page);
		// The M7 Trade control made the header a four-toggle row (graphics · mute ·
		// trade · help) that over-subscribed the 390px panel: the title and "Turn N"
		// wrapped to two lines and the help toggle was shoved flush against (past) the
		// panel's right border. The title now truncates and "Turn N" stays on one line,
		// so the rightmost toggle may never cross the panel's right edge.
		await page.setViewportSize({ width: 390, height: 844 });
		await startMatch(page);

		const geometry = await page.evaluate(() => {
			const hud = document.querySelector('[data-testid="hud"]');
			const help = document.querySelector('[data-testid="hud-help-button"]');
			if (hud === null || help === null) return null;
			return {
				helpRight: help.getBoundingClientRect().right,
				hudRight: hud.getBoundingClientRect().right,
			};
		});
		expect(geometry, "the HUD panel and help toggle should render").not.toBeNull();
		const g = geometry ?? { helpRight: 0, hudRight: 0 };
		expect(
			g.helpRight,
			`the rightmost toggle (right ${g.helpRight}) crosses the panel's right edge (${g.hudRight})`,
		).toBeLessThanOrEqual(g.hudRight + 0.5);
		expect(errors).toEqual([]);
	});
});

test.describe("phone-portrait inspector compression (QA-8)", () => {
	test("opening the inspector never compresses the board or clips tile labels at 390x844", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		// The mandated phone viewport; the mobile-chromium project already runs
		// here, the desktop project opts in explicitly.
		await page.setViewportSize({ width: 390, height: 844 });
		await startMatch(page);

		const measure = () =>
			page.evaluate(() => {
				const box = (el: Element) => {
					const r = el.getBoundingClientRect();
					return { x: r.x, y: r.y, width: r.width, height: r.height };
				};
				const clipped: string[] = [];
				for (const el of document.querySelectorAll(".tile-name")) {
					if (el.scrollHeight > el.clientHeight + 1) {
						clipped.push(el.textContent?.trim() ?? "");
					}
				}
				const grid = document.querySelector(".board-grid");
				const dock = document.querySelector(".board-dock");
				const inspector = document.querySelector(".inspector");
				return {
					gridHeight: grid === null ? 0 : box(grid).height,
					clipped,
					tiles: Array.from(document.querySelectorAll(".tile"), (el) => box(el)),
					inspector: inspector === null ? null : box(inspector),
					dock: dock === null ? null : box(dock),
				};
			});

		// Baseline: closed inspector — full-height board, every label whole.
		const closed = await measure();
		expect(
			closed.clipped,
			`tile names clipped with the inspector closed: ${closed.clipped.join(", ")}`,
		).toEqual([]);

		await page.locator('[data-tile-index="27"]').click();
		const inspector = page.getByTestId("tile-inspector");
		await expect(inspector).toBeVisible();
		// Wait for the rise animation to settle before reading geometry.
		await page.waitForFunction(() => {
			const el = document.querySelector(".inspector");
			return el !== null && getComputedStyle(el).opacity === "1";
		});

		const open = await measure();
		// The board keeps its exact closed-state geometry: the panel floats in
		// the board's grid cell and never steals rows (the regression flexed the
		// frame to its 220px floor and clipped ten labels mid-glyph).
		expect(open.gridHeight).toBeGreaterThan(closed.gridHeight - 2);
		expect(
			open.clipped,
			`tile names clipped with the inspector open: ${open.clipped.join(", ")}`,
		).toEqual([]);

		// The panel is complete, on-screen, never covers a tile (so re-click
		// to close and scan-switching keep working), and never reaches the dock.
		expect(open.inspector, "inspector should render with a box").not.toBeNull();
		const p = open.inspector ?? ZERO;
		expect(p.height, "inspector collapsed to a sliver").toBeGreaterThan(180);
		expect(p.y).toBeGreaterThanOrEqual(0);
		expect(p.y + p.height).toBeLessThanOrEqual(844);
		for (const t of open.tiles) {
			expect(intersects(p, t), "inspector covers a board tile").toBe(false);
		}
		await expect(page.getByTestId("inspector-rent-3")).toBeVisible();
		expect(intersects(p, open.dock ?? ZERO), "inspector covers the HUD dock").toBe(false);
		await expect(page.getByTestId("roll-button")).toBeVisible();
		expect(errors).toEqual([]);
	});
});

test.describe("trade dialog touch floor (M7 QA round 1)", () => {
	test("the trade target chips meet the 44px touch floor on coarse pointers", async ({ page }) => {
		const errors = collectErrors(page);
		// M7 QA regression: the composer's rival selector chips measured 74.9x32px
		// because the coarse-pointer rule at m7.css targeted
		// '.m7-trade-targets .sm-action' while TradeDialog.svelte applied only
		// 'm7-trade-target' — a dead selector, so the shadcn Button kept its
		// h-8 height. The chips now carry the project-wide 'sm-action' class
		// (m2.css: every dialog action is a ≥44px target) and the m7.css
		// coarse rule is live again.
		await page.setViewportSize({ width: 390, height: 844 });
		await startMatch(page, 2);
		await page.getByTestId("trade-button").click();
		const dialog = page.getByTestId("trade-dialog");
		await expect(dialog).toBeVisible();

		// The composer panel enters with the 260ms sm-panel-in scale animation
		// (0.94 → 1); measuring mid-entrance under-reports the chip (44px × 0.96
		// ≈ 42px). Opacity only reaches 1 near the end of the entrance, so once
		// it reads 1 the animation object exists — then require it to be finished
		// (the same signal bits-ui uses to unmount). Under reduced motion the
		// duration collapses to 0.01ms, so this settles instantly.
		await page.waitForFunction(() => {
			const panel = document.querySelector('[data-testid="trade-dialog"]');
			if (panel === null) return false;
			if (getComputedStyle(panel).opacity !== "1") return false;
			return panel.getAnimations().every((a) => a.playState === "finished");
		});

		// The floor is a coarse-pointer (touch) requirement — fine-pointer
		// windows legitimately keep the compact dialog buttons.
		const coarse = await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches);
		test.skip(!coarse, "touch floor applies to coarse pointers only");

		// A 2-player match offers exactly one rival target chip.
		const chips = page.locator('[data-testid^="trade-target-"]');
		await expect(chips).toHaveCount(1);
		const box = await chips.first().boundingBox();
		expect(box, "trade target chip should render with a box").not.toBeNull();
		const b = box ?? ZERO;
		expect(b.width, "trade target chip narrower than the 44px touch floor").toBeGreaterThanOrEqual(
			44,
		);
		expect(
			b.height,
			`trade target chip shorter than the 44px touch floor (got ${b.height}px)`,
		).toBeGreaterThanOrEqual(44);
		expect(errors).toEqual([]);
	});
});

/**
 * M8 a11y/responsive audit (DoD): every reachable screen renders with ZERO
 * horizontal overflow at the three mandated viewports. The long-form Help
 * dialog scrolls INTERNALLY, so the page itself must never gain a horizontal
 * scrollbar — DESIGN-BRIEF §12/§13 ("zero horizontal overflow", "no horizontal
 * scroll") and the milestone's "zero overflow, clipping, or blocked controls".
 * Additive only: no existing test title (and thus no defects.json `-g` check)
 * is touched.
 */
test.describe("horizontal-overflow sweep (M8 a11y audit)", () => {
	const VIEWPORTS = [
		{ name: "desktop", width: 1440, height: 900 },
		{ name: "tablet", width: 768, height: 1024 },
		{ name: "mobile", width: 390, height: 844 },
	] as const;

	/** Positive value = the page scrolls horizontally by that many px. */
	async function horizontalOverflow(page: Page): Promise<number> {
		return page.evaluate(() => {
			const de = document.documentElement;
			return Math.max(de.scrollWidth, document.body.scrollWidth) - window.innerWidth;
		});
	}

	for (const vp of VIEWPORTS) {
		test(`Setup, Board, and Help never overflow horizontally at ${vp.name} (${vp.width}x${vp.height})`, async ({
			page,
		}) => {
			await page.setViewportSize({ width: vp.width, height: vp.height });
			const errors = collectErrors(page);

			// Setup — the app's first screen.
			await page.goto("/");
			await expect(page.getByTestId("launch-button")).toBeVisible();
			expect(await horizontalOverflow(page), `setup @ ${vp.name}`).toBeLessThanOrEqual(1);

			// Board — all 28 perimeter tiles render, no horizontal scroll.
			await startMatch(page);
			await expect(page.getByTestId("board")).toBeVisible();
			expect(await horizontalOverflow(page), `board @ ${vp.name}`).toBeLessThanOrEqual(1);
			await expect(page.locator("[data-tile-index]")).toHaveCount(28);

			// Help — a long dialog that scrolls internally, never the page.
			await page.getByTestId("hud-help-button").click();
			await expect(page.getByTestId("help-dialog")).toBeVisible();
			expect(await horizontalOverflow(page), `help @ ${vp.name}`).toBeLessThanOrEqual(1);
			await page.getByTestId("help-close-button").click();
			await expect(page.getByTestId("help-dialog")).toBeHidden();

			expect(errors).toEqual([]);
		});
	}
});
