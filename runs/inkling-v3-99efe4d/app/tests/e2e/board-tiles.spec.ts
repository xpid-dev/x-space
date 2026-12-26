import { expect, type Page, test } from "@playwright/test";

/**
 * Regression guard for the mobile tile-legibility floor (REV-2).
 *
 * Runs only under the mobile-chromium project (touch viewport 390x844):
 * every tile's name must render un-rotated at a legible size, fit its
 * column, and keep the tag/index/hint labels visible. The desktop project
 * skips this spec (the mobile layout floor does not apply).
 */

async function startGame(page: Page) {
	await page.goto("/?seed=1");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("count-option-2").click();
	await page.getByTestId("start-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("all 28 tiles render readable, un-rotated, clipped-free names at mobile with visible labels", async ({
	page,
}) => {
	const viewport = page.viewportSize();
	test.skip(
		!viewport || viewport.width > 560,
		"mobile-viewport floor — skipped on desktop project",
	);

	await startGame(page);

	const report = await page.evaluate(() => {
		return [...document.querySelectorAll<HTMLElement>("[data-testid^='tile-']")].map((tile) => {
			const name = tile.querySelector<HTMLElement>(".tile-name");
			const tag = tile.querySelector<HTMLElement>(".tile-tag, .tile-hint");
			const index = tile.querySelector<HTMLElement>(".tile-index");
			const tokens = [...tile.querySelectorAll<HTMLElement>(".token")];
			const nameCs = name ? getComputedStyle(name) : null;
			const tagCs = tag ? getComputedStyle(tag) : null;
			const indexCs = index ? getComputedStyle(index) : null;
			const rect = tile.getBoundingClientRect();
			const lineHeight = nameCs
				? Number.parseFloat(nameCs.lineHeight) || Number.parseFloat(nameCs.fontSize ?? "0") * 1.5
				: 0;
			const nameText = name?.textContent?.trim() ?? "";
			const wordCount = nameText ? nameText.split(/\s+/).length : 0;
			return {
				idx: tile.getAttribute("data-tile-index"),
				transform: nameCs?.transform ?? null,
				fontSize: nameCs ? Number.parseFloat(nameCs.fontSize) : 0,
				spillX: name ? name.scrollWidth - name.clientWidth : 0,
				spillY: name ? name.scrollHeight - name.clientHeight : 0,
				lineCount: name ? Math.round(name.clientHeight / Math.max(lineHeight, 1)) : 0,
				wordCount,
				tagDisplay: tagCs?.display ?? null,
				tagOverflowX: tag ? tag.scrollWidth - tag.clientWidth : 0,
				indexDisplay: indexCs?.display ?? null,
				tokenCount: tokens.length,
				maxTokenBottom: tokens.length
					? Math.max(...tokens.map((t) => t.getBoundingClientRect().bottom))
					: null,
				tileBottom: rect.bottom,
			};
		});
	});

	function transformIsPureTranslation(transform: string | null): boolean {
		if (!transform || transform === "none") return true;
		const m = /matrix\(([^)]+)\)/.exec(transform);
		if (!m) return false;
		const [a, b, c, d] = m[1].split(",").map((s) => Number.parseFloat(s));
		return (
			Math.abs(a - 1) < 1e-3 && Math.abs(b) < 1e-3 && Math.abs(c) < 1e-3 && Math.abs(d - 1) < 1e-3
		);
	}

	expect(report, "board must render all 28 tiles").toHaveLength(28);
	for (const tile of report) {
		const label = `tile ${tile.idx}`;
		expect(
			transformIsPureTranslation(tile.transform),
			`${label} name must not be rotated: ${tile.transform}`,
		).toBe(true);
		// Legibility floor: every name renders at >= 5.4px. Most names render at
		// 6.4px or larger; only words wider than the ~43px tile interior (the
		// 12-letter "Transmission") render at the fitted 5.44px floor.
		expect(tile.fontSize, `${label} name too small — expected >= 5.4px`).toBeGreaterThanOrEqual(
			5.4,
		);
		expect(tile.spillX, `${label} name spills past the tile`).toBeLessThanOrEqual(0.5);
		expect(tile.spillY, `${label} name spills past the tile`).toBeLessThanOrEqual(0.5);
		// Single words never break mid-word: they render on one line.
		if (tile.wordCount === 1) {
			expect(
				tile.lineCount,
				`${label} single-word name must render on one line`,
			).toBeLessThanOrEqual(1);
		}
		if (tile.tagDisplay !== null) {
			expect(tile.tagDisplay, `${label} tag must be visible`).not.toBe("none");
			expect(tile.tagOverflowX, `${label} tag must not clip`).toBeLessThanOrEqual(0.5);
		}
		if (tile.indexDisplay !== null) {
			expect(tile.indexDisplay, `${label} index must be visible`).not.toBe("none");
		}
		if (tile.tokenCount > 0 && tile.maxTokenBottom !== null) {
			expect(tile.maxTokenBottom, `${label} tokens must stay inside the tile`).toBeLessThanOrEqual(
				tile.tileBottom + 0.5,
			);
		}
	}
});
