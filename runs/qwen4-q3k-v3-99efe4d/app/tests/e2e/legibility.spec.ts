import { expect, type Page, test } from "@playwright/test";

/**
 * Regression guards for the two Milestone-1 rendering defects (QA-1, QA-2).
 *
 * QA-1: HUD dice collapsed into blank panels because `padding: 17%` on `.die`
 *   resolved against the wide containing block under global border-box, which
 *   inflated the die and collapsed the 3x3 pip grid to ~0px. Guard: the die
 *   must stay within its size clamp and every lit pip must have real area.
 *
 * QA-2: mobile tile labels garbled at 390x844 because letter-spaced ~7px
 *   uppercase rasterized into mid-word-looking splits at DPR1. Guard: no tile
 *   name word may span more than one line box, names must not clip, and the
 *   mobile override must keep letter-spacing at 0.
 *
 * QA-1 (M2 round 2): the same garble class resurfaced on tablet (768x1024):
 *   ~91px tiles sit below the 120px container-query threshold, so the base
 *   8px type kept letter-spacing and the zero-spacing/bold treatment was
 *   gated behind a <=480px viewport media query tablet never hit. The floor
 *   is now container-driven: every tile under 120px wide must compute
 *   letter-spacing 0 and font-weight >= 700. Guard below.
 *
 * Determinism: the `?dice=` seam forces faces; assertions are web-first checks
 *   of settled DOM state. No sleeps/timers anywhere.
 */

async function launch(page: Page, dice: string): Promise<void> {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByTestId("setup")).toBeVisible();
	await page.getByTestId("count-2").click();
	await page.getByTestId("launch").click();
	await expect(page.getByTestId("board")).toBeVisible();
	// Ensure the board webfont is applied before measuring rendered glyphs.
	await page.evaluate(() => document.fonts.ready);
}

/** Returns words whose rendered glyphs span more than one line box. */
function brokenWordsScript(): string {
	return `(() => {
		const broken = [];
		for (const el of document.querySelectorAll('.tile-name')) {
			const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
			let node; let offset = 0;
			while ((node = walker.nextNode())) {
				const text = node.textContent;
				const re = /\\S+/g; let m;
				while ((m = re.exec(text))) {
					const range = document.createRange();
					range.setStart(node, offset + m.index);
					range.setEnd(node, offset + m.index + m[0].length);
					const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
					if (tops.size > 1) broken.push(el.textContent + ': ' + m[0]);
				}
				offset += text.length;
			}
		}
		return broken;
	})()`;
}

test("dice render as sized faces with visible pips after a roll", async ({ page }) => {
	await launch(page, "3,4");
	await page.getByTestId("roll").click();
	// Settled seam: the sum reflects the forced faces (3 + 4 = 7).
	await expect(page.getByTestId("dice-sum")).toHaveText("7");

	const dice = await page.evaluate(() =>
		[...document.querySelectorAll(".die")].map((d) => {
			const el = d as HTMLElement;
			return { w: el.offsetWidth, h: el.offsetHeight };
		}),
	);
	expect(dice).toHaveLength(2);
	for (const d of dice) {
		// clamp(34px, 6.4vmin, 52px) border-box => 34..52 layout px (offsetWidth
		// ignores the transient pop-animation transform).
		expect(d.w).toBeGreaterThanOrEqual(34);
		expect(d.w).toBeLessThanOrEqual(54);
		expect(d.h).toBeGreaterThanOrEqual(34);
	}

	// Lit pips must have real, non-zero area (the original bug collapsed them).
	const pips = await page.evaluate(() =>
		[...document.querySelectorAll(".pip--on")].map((p) => {
			const el = p as HTMLElement;
			return { w: el.offsetWidth, h: el.offsetHeight };
		}),
	);
	expect(pips.length).toBeGreaterThanOrEqual(1);
	for (const p of pips) {
		expect(p.w).toBeGreaterThan(1);
		expect(p.h).toBeGreaterThan(1);
	}
});

test("tile names never break mid-word and never clip", async ({ page }) => {
	await launch(page, "1,1");

	const broken = await page.evaluate(brokenWordsScript());
	expect(broken).toEqual([]);

	// No name may be clipped by its tile (overflow hidden would hide glyphs).
	const clipped = await page.evaluate(() =>
		[...document.querySelectorAll(".tile-name")]
			.filter((el) => el.scrollWidth > el.clientWidth + 1)
			.map((el) => el.textContent),
	);
	expect(clipped).toEqual([]);

	// Legibility floor: the board face is present and sized for reading.
	const sizes = await page.evaluate(() =>
		[...document.querySelectorAll(".tile-name")].map((el) =>
			Number.parseFloat(getComputedStyle(el).fontSize),
		),
	);
	expect(sizes.length).toBe(28);
	for (const s of sizes) expect(s).toBeGreaterThanOrEqual(7);
});

test("mobile override keeps tile letter-spacing at zero (DPR1 garble guard)", async ({ page }) => {
	const viewport = page.viewportSize();
	// The letter-spacing garble guard only applies to the phone breakpoint.
	if (!viewport || viewport.width > 480) return;
	await launch(page, "1,1");
	const spacing = await page.evaluate(() =>
		[...document.querySelectorAll(".tile-name, .tile--corner .tile-name")].map(
			(el) => getComputedStyle(el).letterSpacing,
		),
	);
	for (const s of spacing) expect(["0px", "normal"]).toContain(s);
});

test.describe("tablet small-tile legibility floor (QA-1 M2 round 2)", () => {
	test.use({ viewport: { width: 768, height: 1024 } });

	test("sub-120px tiles keep zero letter-spacing and bold weight", async ({ page }) => {
		await launch(page, "1,1");

		const regime = await page.evaluate(() =>
			[...document.querySelectorAll(".tile-name")].map((el) => {
				const tile = el.closest(".tile") as HTMLElement | null;
				const cs = getComputedStyle(el);
				return {
					name: el.textContent ?? "",
					tilePx: tile ? tile.getBoundingClientRect().width : 0,
					letterSpacing: cs.letterSpacing,
					fontWeight: Number.parseInt(cs.fontWeight, 10),
				};
			}),
		);

		expect(regime).toHaveLength(28);
		// Non-vacuity: tablet tiles really are in the small-tile regime the
		// container-driven floor targets (DESIGN-BRIEF §2 tablet legibility).
		for (const r of regime) expect(r.tilePx).toBeLessThan(120);
		for (const r of regime) {
			expect(["0px", "normal"]).toContain(r.letterSpacing);
			expect(r.fontWeight).toBeGreaterThanOrEqual(700);
		}
	});

	test("tablet tile names never break mid-word and never clip", async ({ page }) => {
		await launch(page, "1,1");

		const broken = await page.evaluate(brokenWordsScript());
		expect(broken).toEqual([]);

		const clipped = await page.evaluate(() =>
			[...document.querySelectorAll(".tile-name")]
				.filter((el) => el.scrollWidth > el.clientWidth + 1)
				.map((el) => el.textContent),
		);
		expect(clipped).toEqual([]);
	});
});
