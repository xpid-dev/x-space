import { expect, test } from "@playwright/test";

test("Setup is the first screen and renders without console or page errors", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});

	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await expect(page.getByTestId("player-count-2")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("board")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("responsive ring and telemetry remain legible", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	const viewport = page.viewportSize();
	const mobile = (viewport?.width ?? 0) <= 700;
	await page.goto("/");
	const setupSizes = await page
		.locator(".parameter-list span, .hull-label")
		.evaluateAll((elements) =>
			elements.map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
		);
	if (mobile) expect(setupSizes.every((size) => size >= 11)).toBe(true);
	const launchBox = await page.getByTestId("launch-mission").boundingBox();
	if (mobile && launchBox && viewport) {
		expect(launchBox.y + launchBox.height).toBeLessThanOrEqual(viewport.height);
	}
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();

	const boxes = await page.locator(".board-grid article[data-space-index]").evaluateAll((tiles) =>
		tiles.map((tile) => {
			const rect = tile.getBoundingClientRect();
			return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
		}),
	);
	expect(boxes).toHaveLength(28);
	const touches = (a: (typeof boxes)[number], b: (typeof boxes)[number]) => {
		const horizontal =
			(Math.abs(a.right - b.left) <= 8 || Math.abs(b.right - a.left) <= 8) &&
			Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;
		const vertical =
			(Math.abs(a.bottom - b.top) <= 8 || Math.abs(b.bottom - a.top) <= 8) &&
			Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0;
		return horizontal || vertical;
	};
	for (let index = 0; index < boxes.length; index += 1) {
		const current = boxes[index];
		const next = boxes[(index + 1) % boxes.length];
		if (!current || !next) throw new Error("Missing ring tile geometry.");
		expect(touches(current, next), `sector ${index} → ${(index + 1) % 28}`).toBe(true);
		for (let other = index + 1; other < boxes.length; other += 1) {
			if (other === index + 1 || (index === 0 && other === 27)) continue;
			const candidate = boxes[other];
			if (!candidate) throw new Error("Missing ring tile geometry.");
			expect(touches(current, candidate), `non-ring contact ${index}/${other}`).toBe(false);
		}
	}
	if (mobile) {
		const tileSizes = await page
			.locator(".board-grid .orbital-index, .board-grid .tile-name, .board-grid .tile-readout")
			.evaluateAll((elements) =>
				elements.map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
			);
		expect(tileSizes.every((size) => size >= 11)).toBe(true);
		const hudSizes = await page
			.locator(".action-hint, .dispatch li, .active-readout, .fleet-chip-copy span")
			.evaluateAll((elements) =>
				elements.map((element) => Number.parseFloat(getComputedStyle(element).fontSize)),
			);
		expect(hudSizes.every((size) => size >= 11)).toBe(true);
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2)).toBe(
			true,
		);
	}
	expect(errors).toEqual([]);
});
