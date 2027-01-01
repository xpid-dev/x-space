import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

// Regression for QA-1: ship tokens starting on the Earth (00) tile were
// clipped at the tile's bottom edge. Root cause was the token SVG escaping
// its dock cell (no width/height on the <svg>), compounded by a separate
// readout row + wrapping name starving the dock on small tiles. Tokens must
// render fully inside their 2x2 docking bay at every viewport, and no tile
// may scroll-clip its content.

async function launch(page: Page, players = 4) {
	await page.goto("/");
	await expect(page.getByRole("button", { name: `${players} PLAYERS` })).toBeVisible();
	await page.getByRole("button", { name: `${players} PLAYERS` }).click();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator(".tile")).toHaveCount(28);
}

function layoutViolations(page: Page, playerCount: number) {
	return page.evaluate((count) => {
		const inside = (a: DOMRect, b: DOMRect) =>
			a.left >= b.left - 0.5 &&
			a.top >= b.top - 0.5 &&
			a.right <= b.right + 0.5 &&
			a.bottom <= b.bottom + 0.5;
		const violations: string[] = [];
		for (const tile of document.querySelectorAll(".tile")) {
			if (tile.scrollHeight > tile.clientHeight + 1) {
				violations.push(
					`tile ${tile.getAttribute("data-space")} scrolls: ${tile.scrollHeight} > ${tile.clientHeight}`,
				);
			}
		}
		const earth = document.querySelector('[data-space="0"]');
		if (!earth) return ["Earth tile missing"];
		const earthRect = earth.getBoundingClientRect();
		const dock = earth.querySelector('[role="group"]');
		if (!dock) return ["Earth docking bay missing"];
		const dockRect = dock.getBoundingClientRect();
		const tokens = [...earth.querySelectorAll("[data-player]")];
		if (tokens.length !== count) {
			violations.push(`Earth dock holds ${tokens.length} tokens, expected ${count}`);
		}
		for (const token of tokens) {
			const rect = token.getBoundingClientRect();
			if (!inside(rect, earthRect))
				violations.push(`token ${token.getAttribute("data-player")} escapes Earth tile`);
			if (!inside(rect, dockRect))
				violations.push(`token ${token.getAttribute("data-player")} escapes docking bay`);
			if (rect.height < 6)
				violations.push(`token ${token.getAttribute("data-player")} too short: ${rect.height}px`);
			const svg = token.querySelector("svg")?.getBoundingClientRect();
			if (!svg || !inside(svg, rect))
				violations.push(`token ${token.getAttribute("data-player")} SVG escapes token`);
		}
		return violations;
	}, playerCount);
}

test("Earth docking bay fully contains all ship tokens (4 players)", async ({ page }) => {
	await launch(page, 4);
	await expect.poll(() => layoutViolations(page, 4)).toEqual([]);
});

// Regression for QA-2: tile names were single-line `truncate`, so long names
// ("Subspace Transmission", "Wormhole Alpha", ...) ellipsized on tablet and
// mobile. Names must wrap fully legibly — no horizontal or vertical clip —
// at desktop, tablet (768x1024, not a default project viewport), and mobile.
function nameViolations(page: Page) {
	return page.evaluate(() => {
		const violations: string[] = [];
		const names = [...document.querySelectorAll(".tile .tile-name")];
		if (names.length !== 28) violations.push(`expected 28 tile names, found ${names.length}`);
		for (const name of names) {
			if (name.scrollWidth > name.clientWidth + 1)
				violations.push(
					`name clipped horizontally: ${name.textContent} ${name.scrollWidth} > ${name.clientWidth}`,
				);
			if (name.scrollHeight > name.clientHeight + 1)
				violations.push(
					`name clipped vertically: ${name.textContent} ${name.scrollHeight} > ${name.clientHeight}`,
				);
		}
		const subspace = names.filter((n) => n.textContent === "Subspace Transmission");
		if (subspace.length !== 2)
			violations.push(`expected 2 Subspace Transmission tiles, found ${subspace.length}`);
		return violations;
	});
}

test("all 28 tile names are fully legible at desktop, tablet and mobile widths", async ({
	page,
}) => {
	await launch(page, 2);
	await expect.poll(() => nameViolations(page)).toEqual([]);
	await page.setViewportSize({ width: 768, height: 1024 });
	await expect.poll(() => nameViolations(page)).toEqual([]);
	await page.setViewportSize({ width: 390, height: 844 });
	await expect.poll(() => nameViolations(page)).toEqual([]);
});
