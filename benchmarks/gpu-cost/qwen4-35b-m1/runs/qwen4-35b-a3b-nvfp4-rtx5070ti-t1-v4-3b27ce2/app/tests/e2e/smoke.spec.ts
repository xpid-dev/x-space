import { expect, test } from "@playwright/test";

/**
 * QA-1 regression: every tile's name + readout must fit inside the tile box
 * on every viewport (the 390x844 mobile project is the original repro — the
 * fit-content nowrap rows and mid-word name wraps clipped both edges).
 */
test("tile labels fit their tiles without clipping", async ({ page }) => {
	await page.goto("/");
	await page.getByTestId("fleet-count-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await page.evaluate(() => document.fonts.ready);

	const clipped = await page.evaluate(() => {
		const bad: string[] = [];
		const check = (el: Element, label: string): void => {
			if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
				bad.push(
					`${label}: ${el.scrollWidth}x${el.scrollHeight} > ${el.clientWidth}x${el.clientHeight}`,
				);
			}
		};
		for (const tile of document.querySelectorAll("[data-testid^='tile-']")) {
			const id = tile.getAttribute("data-testid");
			check(tile, `tile ${id}`);
			const name = tile.querySelector(".tile-name");
			const readout = tile.querySelector(".tile-readout");
			if (name) check(name, `name ${id}`);
			if (readout) check(readout, `readout ${id}`);
		}
		return bad;
	});
	expect(clipped).toEqual([]);
});

test("app shell renders without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto("/");
	await expect(page.locator("body")).toBeVisible();
	expect(errors).toEqual([]);
});
