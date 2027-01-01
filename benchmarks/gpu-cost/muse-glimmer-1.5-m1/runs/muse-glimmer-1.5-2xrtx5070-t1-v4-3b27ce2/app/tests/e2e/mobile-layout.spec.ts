import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function launch(page: Page, dice = "1,1") {
	await page.goto(`/?dice=${dice}`);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator(".board")).toBeVisible();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
	await expect(page.locator("[data-space-index]")).toHaveCount(28);
}

test("Command Deck never overlaps a tile and all 28 tiles stay in the viewport", async ({
	page,
}) => {
	await launch(page);
	const layout = await page.evaluate(() => {
		const viewport = { width: window.innerWidth, height: window.innerHeight };
		const interior = document.querySelector(".interior")?.getBoundingClientRect();
		const board = document.querySelector(".board")?.getBoundingClientRect();
		const overlaps: string[] = [];
		const offViewport: string[] = [];
		if (!interior || !board) return { viewport, overlaps, offViewport, boardScrolls: true };
		document.querySelectorAll("[data-space-index]").forEach((el) => {
			const r = el.getBoundingClientRect();
			const ox = Math.min(r.right, interior.right) - Math.max(r.left, interior.left);
			const oy = Math.min(r.bottom, interior.bottom) - Math.max(r.top, interior.top);
			if (ox > 2 && oy > 2) overlaps.push(el.getAttribute("data-space-index") ?? "?");
			if (
				r.left < -1 ||
				r.top < -1 ||
				r.right > viewport.width + 1 ||
				r.bottom > viewport.height + 1
			) {
				offViewport.push(el.getAttribute("data-space-index") ?? "?");
			}
		});
		const boardEl = document.querySelector(".board") as HTMLElement;
		return {
			viewport,
			overlaps,
			offViewport,
			boardScrolls: boardEl.scrollHeight > boardEl.clientHeight + 1,
		};
	});
	expect(layout.overlaps).toEqual([]);
	expect(layout.offViewport).toEqual([]);
	expect(layout.boardScrolls).toBe(false);
});
