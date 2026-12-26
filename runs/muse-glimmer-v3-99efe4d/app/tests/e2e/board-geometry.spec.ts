import { expect, test } from "@playwright/test";

// Regression (M4 R2 REV-1): the grid placement style lived on the inner
// tile <div>, but the grid item is the <button> rendered by
// PopoverTrigger (FloatingLayerAnchor renders no element), so tiles
// auto-placed row-major in SPACES order and the interior filled instead
// of forming a ring around the HUD void. This pins the actual rendered
// geometry against geometry.ts's perimeter mapping.
test("tiles sit on the perimeter ring in geometry order", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();

	const tiles = await page.evaluate(() => {
		const out: {
			index: number;
			name: string;
			x: number;
			y: number;
			width: number;
			height: number;
			cx: number;
			cy: number;
			/** Grid placement carried by the tile's <button> (grid item). */
			buttonGridColumn: string | null;
			buttonGridRow: string | null;
		}[] = [];
		for (const el of document.querySelectorAll("[data-space-name]")) {
			const rect = el.getBoundingClientRect();
			const button = el.parentElement;
			out.push({
				index: Number(el.getAttribute("data-space")),
				name: el.getAttribute("data-space-name") ?? "",
				x: rect.x,
				y: rect.y,
				width: rect.width,
				height: rect.height,
				cx: rect.x + rect.width / 2,
				cy: rect.y + rect.height / 2,
				buttonGridColumn: button?.style.gridColumn ?? null,
				buttonGridRow: button?.style.gridRow ?? null,
			});
		}
		return { tiles: out, width: window.innerWidth, height: window.innerHeight };
	});

	expect(tiles.tiles).toHaveLength(28);
	const byIndex = new Map(tiles.tiles.map((t) => [t.index, t]));
	expect(byIndex.size).toBe(28);

	// Every tile's <button> carries its explicit 1-based grid placement
	// (col 8/row 8 for Earth, col 1/row 1 for Black Hole, …).
	for (const tile of tiles.tiles) {
		expect(tile.buttonGridColumn, tile.name).toMatch(/^[1-8]$/);
		expect(tile.buttonGridRow, tile.name).toMatch(/^[1-8]$/);
	}
	expect(byIndex.get(0)?.buttonGridColumn).toBe("8"); // Earth: bottom-right
	expect(byIndex.get(0)?.buttonGridRow).toBe("8");
	expect(byIndex.get(14)?.buttonGridColumn).toBe("1"); // Black Hole: top-left
	expect(byIndex.get(14)?.buttonGridRow).toBe("1");
	expect(byIndex.get(7)?.buttonGridColumn).toBe("1"); // Wormhole Alpha: bottom-left
	expect(byIndex.get(7)?.buttonGridRow).toBe("8");
	expect(byIndex.get(21)?.buttonGridColumn).toBe("8"); // Wormhole Beta: top-right
	expect(byIndex.get(21)?.buttonGridRow).toBe("1");

	// Every tile centre lies on the perimeter: outside the interior 6×6
	// void (CSS grid lines 2..8 ⇒ x in (W/8, 7W/8), y in (H/8, 7H/8)).
	for (const tile of tiles.tiles) {
		const onPerimeter =
			tile.cx <= tiles.width / 8 + 1 ||
			tile.cx >= (7 * tiles.width) / 8 - 1 ||
			tile.cy <= tiles.height / 8 + 1 ||
			tile.cy >= (7 * tiles.height) / 8 - 1;
		expect(onPerimeter, `${tile.name} centre (${tile.cx}, ${tile.cy})`).toBe(true);
	}

	// Corners are the extreme tiles in each quadrant.
	const maxX = Math.max(...tiles.tiles.map((t) => t.x));
	const minX = Math.min(...tiles.tiles.map((t) => t.x));
	const maxY = Math.max(...tiles.tiles.map((t) => t.y));
	const minY = Math.min(...tiles.tiles.map((t) => t.y));
	expect(byIndex.get(0)?.x, "Earth is rightmost").toBe(maxX);
	expect(byIndex.get(0)?.y, "Earth is bottom-most").toBe(maxY);
	expect(byIndex.get(14)?.x, "Black Hole is leftmost").toBe(minX);
	expect(byIndex.get(14)?.y, "Black Hole is top-most").toBe(minY);
	expect(byIndex.get(21)?.x, "Wormhole Beta is rightmost").toBe(maxX);
	expect(byIndex.get(21)?.y, "Wormhole Beta is top-most").toBe(minY);
	expect(byIndex.get(7)?.x, "Wormhole Alpha is leftmost").toBe(minX);
	expect(byIndex.get(7)?.y, "Wormhole Alpha is bottom-most").toBe(maxY);

	// Ring order along the edges: bottom runs right→left (0→7), top runs
	// left→right (14→21), so consecutive indices move monotonically.
	const xs = (indices: number[]) => indices.map((i) => byIndex.get(i)?.x ?? Number.NaN);
	const bottom = xs([0, 1, 2, 3, 4, 5, 6, 7]);
	for (let i = 1; i < bottom.length; i++) expect(bottom[i]).toBeLessThan(bottom[i - 1] - 1);
	const top = xs([14, 15, 16, 17, 18, 19, 20, 21]);
	for (let i = 1; i < top.length; i++) expect(top[i]).toBeGreaterThan(top[i - 1] + 1);
	const leftYs = [7, 8, 9, 10, 11, 12, 13, 14].map((i) => byIndex.get(i)?.y ?? Number.NaN);
	for (let i = 1; i < leftYs.length; i++) expect(leftYs[i]).toBeLessThan(leftYs[i - 1] - 1);
	const rightYs = [21, 22, 23, 24, 25, 26, 27].map((i) => byIndex.get(i)?.y ?? Number.NaN);
	for (let i = 1; i < rightYs.length; i++) expect(rightYs[i]).toBeGreaterThan(rightYs[i - 1] + 1);

	expect(errors).toEqual([]);
});
