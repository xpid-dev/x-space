import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, players = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`player-count-${players}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

function setDice(page: Page, a: number, b: number): Promise<void> {
	return page.evaluate(([x, y]) => window.__xspaceDebug?.setDice([x, y]), [a, b] as [
		number,
		number,
	]);
}

async function roll(page: Page, a: number, b: number): Promise<void> {
	await setDice(page, a, b);
	await page.getByTestId("roll-dice").click();
}

async function expectAt(page: Page, player: number, space: number): Promise<void> {
	await expect
		.poll(
			async () =>
				page
					.getByTestId("board")
					.locator(`[data-testid="ship-token"][data-player="${player}"]`)
					.getAttribute("data-space"),
			{
				timeout: 5_000,
			},
		)
		.toBe(String(space));
}

test("normal motion animates then settles", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	const errors = await collectErrors(page);
	await launch(page);
	await setDice(page, 3, 4);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "true");
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
	await expectAt(page, 0, 21);
	expect(errors).toEqual([]);
});

test("setup first, then seeded rolls move settled tokens and warp 7 -> 21", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page);
	await roll(page, 3, 4); // P0: 0 -> 7, warp -> 21
	await expectAt(page, 0, 21);
	await page.getByTestId("end-turn").click();
	await roll(page, 2, 2); // P1: 0 -> 4
	await expectAt(page, 1, 4);
	expect(errors).toEqual([]);
});

test("wrap-around 26 -> 2 with Earth payout", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page);
	await roll(page, 6, 6);
	await page.getByTestId("end-turn").click(); // P0 -> 12
	await roll(page, 6, 6);
	await page.getByTestId("end-turn").click(); // P1 -> 12
	await roll(page, 6, 6);
	await page.getByTestId("end-turn").click(); // P0 -> 24
	await roll(page, 1, 1);
	await page.getByTestId("end-turn").click(); // P1 -> 14 (trapped, harmless)
	await roll(page, 1, 1); // P0: 24 -> 26
	await page.getByTestId("end-turn").click();
	await roll(page, 1, 1); // P1 trapped: doubles escape 14 -> 16
	await page.getByTestId("end-turn").click();
	await roll(page, 2, 2); // P0: 26 -> 2 wrap
	await expectAt(page, 0, 2);
	await expect(page.getByTestId("active-credits")).toContainText("1,700");
	expect(errors).toEqual([]);
});

test("wormhole Beta 21 -> 7 with Earth payout", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page);
	await roll(page, 6, 5);
	await page.getByTestId("end-turn").click(); // P0 -> 11
	await roll(page, 1, 1);
	await page.getByTestId("end-turn").click(); // P1 -> 2
	await roll(page, 5, 5); // P0: 11 -> 21, warp -> 7
	await expectAt(page, 0, 7);
	await expect(page.getByTestId("active-credits")).toContainText("1,700");
	expect(errors).toEqual([]);
});

test("black hole trap, stay-put roll, and doubles escape", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page);
	await roll(page, 6, 6);
	await page.getByTestId("end-turn").click(); // P0 -> 12
	await roll(page, 1, 1);
	await page.getByTestId("end-turn").click(); // P1 -> 2
	await roll(page, 1, 1); // P0: 12 -> 14 trapped
	await expectAt(page, 0, 14);
	await expect(page.getByTestId("command-deck")).toContainText("BLACK HOLE");
	await page.getByTestId("end-turn").click();
	await roll(page, 1, 1);
	await page.getByTestId("end-turn").click(); // P1 -> 4
	await roll(page, 1, 2); // trapped, non-doubles: stays
	await expectAt(page, 0, 14);
	await page.getByTestId("end-turn").click();
	await roll(page, 1, 1);
	await page.getByTestId("end-turn").click(); // P1 -> 6
	await roll(page, 3, 3); // doubles escape: 14 -> 20
	await expectAt(page, 0, 20);
	expect(errors).toEqual([]);
});

test("tile names are fully legible and never clipped", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page);
	const violations = await page.evaluate(() => {
		const bad: string[] = [];
		document.querySelectorAll('[data-testid="board-tile"]').forEach((tile) => {
			const name = tile.querySelector(".name");
			const readout = tile.querySelector(".readout");
			if (!(name instanceof HTMLElement)) {
				bad.push(`${tile.getAttribute("data-space")}: no name`);
				return;
			}
			if (name.scrollWidth > name.clientWidth + 1 || name.scrollHeight > name.clientHeight + 1) {
				bad.push(`${tile.getAttribute("data-space")} name clipped: ${name.textContent}`);
			}
			if (readout instanceof HTMLElement && readout.scrollWidth > readout.clientWidth + 1) {
				bad.push(`${tile.getAttribute("data-space")} readout clipped: ${readout.textContent}`);
			}
		});
		return bad;
	});
	expect(violations).toEqual([]);
	const nameAt = (space: number) =>
		page.locator(`[data-testid="board-tile"][data-space="${space}"] .name`);
	await expect(nameAt(4)).toHaveText("Cosmic Anomaly");
	await expect(nameAt(11)).toHaveText("Subspace Transmission");
	await expect(nameAt(14)).toHaveText("Black Hole");
	await expect(nameAt(21)).toHaveText("Wormhole Beta");
	await expect(nameAt(24)).toHaveText("Triangulum");
	await expect(nameAt(26)).toHaveText("Orbital Gateway");
	await expect(nameAt(27)).toHaveText("The Moon");
	expect(errors).toEqual([]);
});

test("ship token hops with Z-lift during flight", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	const errors = await collectErrors(page);
	await launch(page);
	await setDice(page, 3, 4); // 7 steps: 0 -> 7, warp -> 21
	await page.getByTestId("roll-dice").click();
	await page.waitForFunction(() => document.querySelector(".ship-token.hopping") !== null, {
		timeout: 5_000,
	});
	await expect(page.getByTestId("board")).toHaveAttribute("data-animating", "false");
	await expectAt(page, 0, 21);
	expect(errors).toEqual([]);
});
