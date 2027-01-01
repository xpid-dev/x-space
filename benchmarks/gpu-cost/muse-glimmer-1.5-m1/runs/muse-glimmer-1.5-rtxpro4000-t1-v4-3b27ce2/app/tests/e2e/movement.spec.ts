import { expect, type Page, test } from "@playwright/test";

interface PlayerSnapshot {
	position: number;
	credits: number;
	inBlackHole: boolean;
}
interface StateSnapshot {
	players: PlayerSnapshot[];
	currentPlayerIndex: number;
}

async function setRoll(page: Page, d1: number, d2: number) {
	await page.evaluate(
		([a, b]) => {
			const h = (window as unknown as { __XSPACE__: { setNextRoll(x: number, y: number): void } })
				.__XSPACE__;
			h.setNextRoll(a, b);
		},
		[d1, d2] as const,
	);
}

async function getState(page: Page): Promise<StateSnapshot | null> {
	return page.evaluate(() =>
		(
			window as unknown as { __XSPACE__: { getState(): StateSnapshot | null } }
		).__XSPACE__.getState(),
	);
}

async function getDisplayPositions(page: Page): Promise<Record<string, number>> {
	return page.evaluate(() =>
		(
			window as unknown as { __XSPACE__: { getDisplayPositions(): Record<string, number> } }
		).__XSPACE__.getDisplayPositions(),
	);
}

async function launch(page: Page, players = 2) {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: `${players} PLAYERS` }).click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
}

async function expectPlayer(page: Page, index: number, position: number) {
	await expect
		.poll(async () => (await getState(page))?.players[index]?.position, { timeout: 5000 })
		.toBe(position);
}

test("setup is the first screen and launch reaches the board", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	await expect(page.locator('[data-tile="0"]')).toHaveCount(0);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator('[data-tile="0"]')).toBeVisible();
	await expect(page.locator('[data-tile="27"]')).toBeVisible();
	expect(errors).toEqual([]);
});

test("all 28 tiles render at distinct positions without clipped content", async ({ page }) => {
	await launch(page);
	const tiles = await page.evaluate(() =>
		Array.from(document.querySelectorAll<HTMLElement>("[data-tile]")).map((el) => {
			const r = el.getBoundingClientRect();
			return {
				index: el.dataset.tile,
				x: Math.round(r.x),
				y: Math.round(r.y),
				scrollHeight: el.scrollHeight,
				clientHeight: el.clientHeight,
				scrollWidth: el.scrollWidth,
				clientWidth: el.clientWidth,
				ariaLabel: el.getAttribute("aria-label"),
			};
		}),
	);
	expect(tiles).toHaveLength(28);
	expect(new Set(tiles.map((t) => t.index)).size).toBe(28);
	// No two tiles share a cell (REV-1/QA-1: Black Hole 14 stacked under Saturn 15).
	expect(new Set(tiles.map((t) => `${t.x},${t.y}`)).size).toBe(28);
	const blackHole = tiles.find((t) => t.index === "14");
	const saturn = tiles.find((t) => t.index === "15");
	expect(blackHole?.ariaLabel).toContain("Black Hole");
	// Top-left corner: same row as its top-edge neighbour, one column to its left.
	expect(blackHole?.y).toBe(saturn?.y);
	expect((blackHole?.x ?? 0) < (saturn?.x ?? 0)).toBe(true);
	// No tile clips its content vertically or horizontally (QA-2).
	for (const t of tiles) {
		expect(t.scrollHeight, `tile ${t.index} vertical overflow`).toBeLessThanOrEqual(
			t.clientHeight + 1,
		);
		expect(t.scrollWidth, `tile ${t.index} horizontal overflow`).toBeLessThanOrEqual(
			t.clientWidth + 1,
		);
	}
});

test("movement, wrap-around and wormhole warp settle correctly", async ({ page }) => {
	await launch(page);

	await setRoll(page, 3, 4); // player 0: 0 -> 7 (Alpha) -> warp to 21
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 0, 21);
	expect((await getState(page))?.players[0]?.credits).toBe(1500);
	// Displayed token position settles with the engine state under the e2e seam.
	await expect.poll(async () => (await getDisplayPositions(page))["0"], { timeout: 5000 }).toBe(21);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 1, 2); // player 1: 0 -> 3
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 1, 3);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 3, 3); // player 0: 21 -> 27
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 0, 27);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 1, 2); // player 1: 3 -> 6
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 1, 6);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 1, 2); // player 0: 27 -> 2, wrapping past Earth (+200)
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 0, 2);
	expect((await getState(page))?.players[0]?.credits).toBe(1700);
});

test("black hole traps, then fuel releases the ship", async ({ page }) => {
	await launch(page);

	await setRoll(page, 6, 6); // player 0: 0 -> 12
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 0, 12);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 1, 2); // player 1: 0 -> 3
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 1, 3);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 1, 1); // player 0: 12 -> 14, trapped
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect
		.poll(async () => (await getState(page))?.players[0]?.inBlackHole, { timeout: 5000 })
		.toBe(true);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 1, 2); // player 1: 3 -> 6
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expectPlayer(page, 1, 6);

	await page.getByRole("button", { name: "END TURN" }).click();
	await setRoll(page, 1, 2); // player 0 pays fuel, escapes, 14 -> 17
	await page.getByRole("button", { name: "PAY 50 CR FUEL & ROLL" }).click();
	await expect
		.poll(async () => (await getState(page))?.players[0]?.inBlackHole, { timeout: 5000 })
		.toBe(false);
	await expectPlayer(page, 0, 17);
	expect((await getState(page))?.players[0]?.credits).toBe(1450);
});
