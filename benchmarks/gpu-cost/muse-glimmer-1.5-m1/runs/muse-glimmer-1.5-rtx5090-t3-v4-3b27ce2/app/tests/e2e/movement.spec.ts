import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, rolls: string): Promise<string[]> {
	const errors = watchErrors(page);
	await page.goto(`/?rolls=${rolls}`);
	await expect(page.getByRole("button", { name: "Launch Mission" })).toBeVisible();
	await page.getByRole("button", { name: "Launch Mission" }).click();
	await expect(page.locator(".board-grid")).toBeVisible();
	return errors;
}

async function assertSettled(page: Page, player: string, space: string): Promise<void> {
	const token = page.locator(`[data-player="${player}"]`);
	await expect(token).toHaveAttribute("data-space", space);
	await expect(token).toHaveAttribute("data-settled", "true");
}

async function roll(page: Page): Promise<void> {
	await expect(page.getByRole("button", { name: "Roll Dice" })).toBeEnabled();
	await page.getByRole("button", { name: "Roll Dice" }).click();
}

async function endTurn(page: Page): Promise<void> {
	await expect(page.getByRole("button", { name: "End Turn" })).toBeEnabled();
	await page.getByRole("button", { name: "End Turn" }).click();
}

test.describe("movement (reduced motion)", () => {
	test.use({ reducedMotion: "reduce" });

	test("opens on the Setup screen and launches to the board", async ({ page }) => {
		const errors = watchErrors(page);
		await page.goto("/?rolls=1,1");
		await expect(page.getByRole("button", { name: "Launch Mission" })).toBeVisible();
		await expect(page.locator(".board-grid")).toHaveCount(0);
		await page.getByRole("button", { name: "Launch Mission" }).click();
		await expect(page.locator(".board-grid")).toBeVisible();
		await expect(page.locator(".tile")).toHaveCount(28);
		expect(errors).toEqual([]);
	});

	test("plain move advances the active ship", async ({ page }) => {
		const errors = await launch(page, "2,3");
		await roll(page);
		await assertSettled(page, "Vanguard", "5");
		expect(errors).toEqual([]);
	});

	test("wraps 26 -> 2 through Earth", async ({ page }) => {
		const errors = await launch(page, "6,6,1,1,6,6,1,1,1,1,1,1,1,3");
		await roll(page);
		await assertSettled(page, "Vanguard", "12");
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Cassini", "2");
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Vanguard", "24");
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Cassini", "4");
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Vanguard", "26");
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Cassini", "6");
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Vanguard", "2");
		expect(errors).toEqual([]);
	});

	test("Wormhole Alpha warps 7 -> 21", async ({ page }) => {
		const errors = await launch(page, "3,4");
		await roll(page);
		await assertSettled(page, "Vanguard", "21");
		expect(errors).toEqual([]);
	});

	test("Wormhole Beta warps 21 -> 7 with Earth grant", async ({ page }) => {
		const errors = await launch(page, "6,6,1,1,3,3,1,1,1,2");
		await roll(page);
		await assertSettled(page, "Vanguard", "12");
		await endTurn(page);
		await roll(page);
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Vanguard", "18");
		await endTurn(page);
		await roll(page);
		await endTurn(page);
		await roll(page);
		await assertSettled(page, "Vanguard", "7");
		await expect(page.locator(".standings")).toContainText("1,700 CR");
		expect(errors).toEqual([]);
	});

	test("Black Hole traps, non-doubles stay, doubles escape", async ({ page }) => {
		const errors = await launch(page, "6,6,1,1,1,1,1,1,1,2,1,1,2,2");
		await roll(page);
		await endTurn(page);
		await roll(page);
		await endTurn(page);
		await roll(page); // Vanguard 2 -> 14, trapped
		await assertSettled(page, "Vanguard", "14");
		await endTurn(page);
		await roll(page);
		await endTurn(page);
		await roll(page); // trapped non-doubles -> stay
		await assertSettled(page, "Vanguard", "14");
		await endTurn(page);
		await roll(page);
		await endTurn(page);
		await roll(page); // doubles -> escape to 18
		await assertSettled(page, "Vanguard", "18");
		expect(errors).toEqual([]);
	});

	test("paid escape clears the trap without moving", async ({ page }) => {
		const errors = await launch(page, "6,6,1,1,1,1");
		await roll(page);
		await endTurn(page);
		await roll(page);
		await endTurn(page);
		await roll(page); // Vanguard -> 14, trapped
		await assertSettled(page, "Vanguard", "14");
		await page.getByRole("button", { name: "Pay 50 CR Escape" }).click();
		await expect(page.locator(".standings")).toContainText("1,450 CR");
		await assertSettled(page, "Vanguard", "14");
		expect(errors).toEqual([]);
	});
});

test.describe("tile labels (QA-1)", () => {
	test("all 28 tiles show index, full name, and a readable readout without clipping", async ({
		page,
	}) => {
		const errors = await launch(page, "1,1");
		await expect(page.locator(".tile")).toHaveCount(28);
		const clipped = await page
			.locator(".tile")
			.evaluateAll((tiles) =>
				tiles
					.filter((t) => t.scrollWidth > t.clientWidth + 1)
					.map((t) => t.getAttribute("data-space")),
			);
		expect(clipped).toEqual([]);
		// The readout must sit above the dock, never shrunk underneath it.
		const overlapped = await page.locator(".tile").evaluateAll((tiles) =>
			tiles
				.filter((t) => {
					const readout = t.querySelector(".tile-readout")?.getBoundingClientRect();
					const dock = t.querySelector(".tile-dock")?.getBoundingClientRect();
					return readout !== undefined && dock !== undefined && readout.bottom > dock.top + 1;
				})
				.map((t) => t.getAttribute("data-space")),
		);
		expect(overlapped).toEqual([]);
		await expect(page.locator(".tile-readout")).toHaveCount(28);
		for (const tile of await page.locator(".tile-readout").all()) {
			await expect(tile).toBeVisible();
			expect((await tile.textContent())?.trim().length).toBeGreaterThan(0);
		}
		// Spot-check the tiles clipped/hidden at 390px: long names + special readouts.
		await expect(page.locator('.tile[data-space="17"]')).toContainText("Sombrero");
		await expect(page.locator('.tile[data-space="24"]')).toContainText("Triangulum");
		await expect(page.locator('.tile[data-space="0"] .tile-readout')).toContainText("+200");
		await expect(page.locator('.tile[data-space="7"] .tile-readout')).toContainText("WARP");
		expect(errors).toEqual([]);
	});
});

test.describe("movement (full choreography)", () => {
	test("dice tumble and tile flight settle within the assertion budget", async ({ page }) => {
		const errors = await launch(page, "2,3");
		await roll(page);
		await assertSettled(page, "Vanguard", "5");
		expect(errors).toEqual([]);
	});
});
