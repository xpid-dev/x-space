import { expect, type Page, test } from "@playwright/test";

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page) {
	await page.goto("/");
	await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator(".board-grid")).toBeVisible();
}

/**
 * QA-1 regression: both ships start on Earth (00). The dock must be a real
 * 2x2 bay — tokens fully inside it, proportionate (not ~11px strips), and
 * empty cells must still render dashed slots.
 */
test("dock is a usable 2x2 bay with recognizable ship tokens", async ({ page }) => {
	const errors = trackErrors(page);
	await launch(page);
	await expect(page.locator('[data-space="0"] .ship-token')).toHaveCount(2);

	const metrics = await page.evaluate(() => {
		const measure = (index: number) => {
			const tile = document.querySelector(`[data-space="${index}"]`) as HTMLElement;
			const dock = tile.querySelector(".dock") as HTMLElement;
			const tr = tile.getBoundingClientRect();
			const dr = dock.getBoundingClientRect();
			const tokens = [...dock.querySelectorAll(".ship-token")].map((el) => {
				const r = el.getBoundingClientRect();
				const svg = el.querySelector("svg")?.getBoundingClientRect();
				return {
					x: r.x,
					y: r.y,
					width: r.width,
					height: r.height,
					svgHeight: svg?.height ?? 0,
					inDock:
						r.x >= dr.x - 1 &&
						r.y >= dr.y - 1 &&
						r.x + r.width <= dr.x + dr.width + 1 &&
						r.y + r.height <= dr.y + dr.height + 1,
				};
			});
			return {
				tileHeight: tr.height,
				dockHeight: dr.height,
				dockChildren: dock.children.length,
				slotCount: dock.querySelectorAll(".dock-slot").length,
				tokens,
			};
		};
		return { earth: measure(0), empty: measure(1) };
	});

	const wide = (page.viewportSize()?.width ?? 0) >= 1000;
	// Always exactly four dock cells, occupied or not.
	expect(metrics.earth.dockChildren).toBe(4);
	expect(metrics.earth.slotCount).toBe(2);
	expect(metrics.empty.dockChildren).toBe(4);
	expect(metrics.empty.slotCount).toBe(4);
	// Dock keeps the bulk of the tile, not a sliver under the header.
	expect(metrics.earth.dockHeight).toBeGreaterThanOrEqual(metrics.earth.tileHeight * 0.35);
	expect(metrics.earth.tokens).toHaveLength(2);
	for (const token of metrics.earth.tokens) {
		expect(token.inDock).toBe(true);
		// A token fills one dock row (~half the dock) and its hull SVG
		// fills the token, instead of collapsing to an ~11px strip.
		expect(token.height).toBeGreaterThanOrEqual(metrics.earth.dockHeight * 0.4);
		expect(token.height).toBeGreaterThanOrEqual(wide ? 16 : 12);
		expect(token.svgHeight).toBeGreaterThanOrEqual(token.height * 0.8);
	}
	// Tokens occupy distinct cells, never overlap.
	const [a, b] = metrics.earth.tokens;
	if (!a || !b) throw new Error("expected two tokens on Earth");
	const overlap =
		a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
	expect(overlap).toBe(false);
	expect(errors).toEqual([]);
});
