import { expect, test } from "@playwright/test";

async function startGame(page: import("@playwright/test").Page, dice: string) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("player-count-2")).toBeVisible();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-testid^="tile-"]')).toHaveCount(28);
	await expect(page.getByTestId("tile-0")).toContainText("Earth");
	await expect(page.getByTestId("tile-14")).toContainText("Black Hole");
	return errors;
}

async function rollAndSettle(page: import("@playwright/test").Page) {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
}

async function expectShip(page: import("@playwright/test").Page, id: number, position: string) {
	await expect(page.getByTestId(`ship-${id}`)).toHaveAttribute("data-position", position);
}

test("plain moves then wrap-around 26 → 2 with Earth grant", async ({ page }) => {
	// P0: 12 → 17 → 23 → 26, then 2+2 wraps 26 → 2 (crosses Earth, +200 CR).
	const errors = await startGame(page, "6,6;1,1;3,2;1,1;3,3;1,1;1,2;1,1;2,2");
	const turns: Array<[number, string]> = [
		[0, "12"],
		[1, "2"],
		[0, "17"],
		[1, "4"],
		[0, "23"],
		[1, "6"],
		[0, "26"],
		[1, "8"],
	];
	for (const [id, position] of turns) {
		await rollAndSettle(page);
		await expectShip(page, id, position);
		await page.getByTestId("end-turn").click();
	}
	await rollAndSettle(page);
	await expectShip(page, 0, "2");
	await expect(page.locator(".command-deck .credits").first()).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("wormhole Alpha 7 → 21", async ({ page }) => {
	const errors = await startGame(page, "3,4;1,1");
	// Player 0: roll 7 lands on Wormhole Alpha → warps to 21
	await rollAndSettle(page);
	await expectShip(page, 0, "21");
	await page.getByTestId("end-turn").click();
	// Player 1: roll 2 → sector 2
	await rollAndSettle(page);
	await expectShip(page, 1, "2");
	expect(errors).toEqual([]);
});

test("wormhole Beta 21 → 7 with Earth grant", async ({ page }) => {
	// P0: 12 → 19, then 1+1 lands on Wormhole Beta (21) → warps to 7 (+200 CR).
	const errors = await startGame(page, "6,6;1,1;3,4;1,1;1,1");
	await rollAndSettle(page);
	await expectShip(page, 0, "12");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await expectShip(page, 1, "2");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await expectShip(page, 0, "19");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await expectShip(page, 1, "4");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await expectShip(page, 0, "7");
	await expect(page.locator(".command-deck .credits").first()).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("all 28 tile names are fully legible (no clipping)", async ({ page }) => {
	await startGame(page, "1,1");
	const clipped = await page.evaluate(() =>
		[...document.querySelectorAll('[data-testid^="tile-"]')]
			.map((tile) => {
				const name = tile.querySelector(".tile-name");
				if (!name)
					return { tile: tile.getAttribute("data-testid"), text: "", clientH: 0, scrollH: 1 };
				return {
					tile: tile.getAttribute("data-testid"),
					text: name.textContent?.trim() ?? "",
					clientH: name.clientHeight,
					scrollH: name.scrollHeight,
				};
			})
			.filter(
				(entry) => entry.text === "" || entry.clientH < 8 || entry.scrollH > entry.clientH + 1,
			),
	);
	expect(clipped).toEqual([]);
	await expect(page.getByTestId("tile-7")).toContainText("Wormhole Alpha");
	await expect(page.getByTestId("tile-11")).toContainText("Subspace Transmission");
	await expect(page.getByTestId("tile-21")).toContainText("Wormhole Beta");
	await expect(page.getByTestId("tile-26")).toContainText("Orbital Gateway");
});

test("Black Hole trap, doubles escape, and fuel escape", async ({ page }) => {
	// P0: 6+6=12 → sector 12; P1: 1+1 → 2; P0: 1+1 → 14 trap; P1: 1+1 → 4;
	// P0: 1+2 non-doubles stay; P1: 1+1 → 6; P0: 2+2 doubles escape → 18
	const errors = await startGame(page, "6,6;1,1;1,1;1,1;1,2;1,1;2,2");
	await rollAndSettle(page);
	await expectShip(page, 0, "12");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await expectShip(page, 0, "14");
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-black-hole", "true");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await page.getByTestId("end-turn").click();
	// Trapped non-doubles: stays at 14
	await rollAndSettle(page);
	await expectShip(page, 0, "14");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page);
	await page.getByTestId("end-turn").click();
	// Doubles escape: 14 + 4 → 18
	await rollAndSettle(page);
	await expectShip(page, 0, "18");
	expect(errors).toEqual([]);
});

test("fuel escape frees a trapped player without moving", async ({ page }) => {
	const errors = await startGame(page, "6,6;1,1;1,1;1,1;1,1");
	await rollAndSettle(page); // P0 → 12
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page); // P1 → 2
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page); // P0 → 14 trapped
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-black-hole", "true");
	await page.getByTestId("end-turn").click();
	await rollAndSettle(page); // P1 → 4
	await page.getByTestId("end-turn").click();
	// P0 trapped again: pay fuel, stay at 14, then roll 1+1 → 16
	await expect(page.getByTestId("pay-fuel")).toBeVisible();
	await page.getByTestId("pay-fuel").click();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-black-hole", "false");
	await expectShip(page, 0, "14");
	await rollAndSettle(page);
	await expectShip(page, 0, "16");
	expect(errors).toEqual([]);
});

test("mobile board has no horizontal overflow", async ({ page }) => {
	await startGame(page, "1,1");
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
	);
	expect(overflow).toBeLessThanOrEqual(0);
});
