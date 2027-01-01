import { expect, type Page, test } from "@playwright/test";

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

test.describe("tile labels", () => {
	test.use({ reducedMotion: "reduce" });

	test("all 28 tiles show their full name and price/rent readout without clipping", async ({
		page,
	}) => {
		const errors = collectErrors(page);
		await page.goto("/?dice=1,1");
		await page.getByRole("button", { name: "LAUNCH MISSION" }).click();

		const tiles = page.locator(".tile");
		await expect(tiles).toHaveCount(28);

		// Full (never first-word-only) name, exactly as in the data.
		const names = await tiles.evaluateAll((els) =>
			els.map((el) => ({
				index: el.getAttribute("data-index"),
				name: el.getAttribute("data-name"),
				text: el.querySelector(".tile-name")?.textContent?.trim() ?? null,
			})),
		);
		for (const tile of names) {
			expect(tile.text, `tile ${tile.index} name`).toBe(tile.name);
		}

		// Nothing is horizontally clipped: text wraps instead of ellipsizing.
		const clipped = await tiles.evaluateAll((els) =>
			els
				.flatMap((el) => [el.querySelector(".tile-name"), el.querySelector(".tile-price")])
				.filter((el): el is Element => el?.checkVisibility() === true)
				.filter((el) => el.scrollWidth > el.clientWidth + 1)
				.map((el) => el.textContent?.trim()),
		);
		expect(clipped).toEqual([]);

		// Price on every property tile, rent on every galaxy tile.
		for (const index of ["1", "2", "5", "6", "26", "27"]) {
			const price = page.locator(`.tile[data-index="${index}"] .tile-price`);
			await expect(price).toBeVisible();
			await expect(price).toContainText("CR");
		}
		for (const index of ["3", "10", "17", "24"]) {
			const price = page.locator(`.tile[data-index="${index}"] .tile-price`);
			await expect(price).toBeVisible();
			await expect(price).toContainText("RENT");
		}
		expect(errors).toEqual([]);
	});
});
