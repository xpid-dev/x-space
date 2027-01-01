import { expect, type Page, test } from "@playwright/test";

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string) {
	const errors = collectErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("launch-button").click();
	await expect(page.getByTestId("command-deck")).toBeVisible();
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "0");
	return errors;
}

async function roll(page: Page) {
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("roll-button")).toBeEnabled();
}

async function rollAndEnd(page: Page) {
	await roll(page);
	await page.getByTestId("end-turn-button").click();
}

test("wrap-around pays the Earth grant", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,6,6,1,1,2,1,1,1,3,1");
	await rollAndEnd(page); // P1 -> 12
	await rollAndEnd(page); // P2 -> 2
	await rollAndEnd(page); // P1 -> 24
	await rollAndEnd(page); // P2 -> 4
	await rollAndEnd(page); // P1 -> 27
	await rollAndEnd(page); // P2 -> 6
	await roll(page); // P1: 27 + 4 = 3, crossing Earth
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "3");
	await expect(page.getByTestId("active-credits")).toHaveText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 to 21", async ({ page }) => {
	const errors = await launch(page, "3,4");
	await roll(page);
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21");
	await expect(page.getByTestId("active-credits")).toHaveText("1,500 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 to 7 and pays +200", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,4,5");
	await rollAndEnd(page); // P1 -> 12
	await rollAndEnd(page); // P2 -> 2
	await roll(page); // P1: 12 + 9 = 21 -> warp to 7
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "7");
	await expect(page.getByTestId("active-credits")).toHaveText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, holds failed rolls, and doubles escape", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,1,1,1,1,3,4,1,1,2,2");
	await rollAndEnd(page); // P1 -> 12
	await rollAndEnd(page); // P2 -> 2
	await rollAndEnd(page); // P1: 12 + 2 = 14, trapped
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "14");
	await rollAndEnd(page); // P2 -> 4
	await rollAndEnd(page); // P1: 3+4 fails, stays
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "14");
	await rollAndEnd(page); // P2 -> 6
	await roll(page); // P1: doubles escape, 14 + 4 = 18
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "18");
	expect(errors).toEqual([]);
});

test("paying 50 CR frees the Black Hole prisoner, who then moves", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,1,1,3,4");
	await rollAndEnd(page); // P1 -> 12
	await rollAndEnd(page); // P2 -> 2
	await roll(page); // P1 trapped at 14 (turn still P1)
	await page.getByTestId("pay-escape-button").click();
	await expect(page.getByTestId("active-credits")).toHaveText("1,450 CR");
	await roll(page); // 14 + 7 = 21 -> warp to 7, +200
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "7");
	await expect(page.getByTestId("active-credits")).toHaveText("1,650 CR");
	expect(errors).toEqual([]);
});

// Regression (QA-1/QA-2): on the 390x844 mobile viewport the 2x2 ship
// docks collapsed to ~0px and price/readout rows were clipped away. Ship
// hulls and readouts must render with real, in-tile geometry everywhere.
async function expectShipsDocked(page: Page, tileIndex: number, ids: number[]) {
	const tileBox = await page.getByTestId(`tile-${tileIndex}`).boundingBox();
	if (!tileBox) throw new Error(`tile-${tileIndex} has no bounding box`);
	for (const id of ids) {
		const ship = page.getByTestId(`ship-${id}`);
		const svgBox = await ship.locator("svg").boundingBox();
		const shipBox = await ship.boundingBox();
		if (!svgBox || !shipBox) {
			throw new Error(`ship-${id} has no visible bounding box on tile-${tileIndex}`);
		}
		expect(svgBox.height, `ship-${id} svg height`).toBeGreaterThanOrEqual(8);
		expect(svgBox.width, `ship-${id} svg width`).toBeGreaterThanOrEqual(8);
		expect(shipBox.x).toBeGreaterThanOrEqual(tileBox.x - 1);
		expect(shipBox.y).toBeGreaterThanOrEqual(tileBox.y - 1);
		expect(shipBox.x + shipBox.width).toBeLessThanOrEqual(tileBox.x + tileBox.width + 1);
		expect(shipBox.y + shipBox.height).toBeLessThanOrEqual(tileBox.y + tileBox.height + 1);
	}
}

// Full expected readout text per tile — a wrapped-but-complete line, not
// an ellipsized prefix. Any missing/clipped value (e.g. the RENT on 26)
// fails here, on both the desktop and mobile projects.
const EXPECTED_READOUTS: Record<number, string> = {
	0: "+200 CR GRANT",
	1: "60 CR · RENT 12",
	2: "80 CR · RENT 16",
	3: "WARP GATE",
	4: "EVENT DECK",
	5: "100 CR · RENT 20",
	6: "120 CR · RENT 24",
	7: "WARP ±14",
	8: "140 CR · RENT 28",
	9: "160 CR · RENT 32",
	10: "WARP GATE",
	11: "GRANT DECK",
	12: "180 CR · RENT 36",
	13: "200 CR · RENT 40",
	14: "DOUBLES / 50 CR",
	15: "220 CR · RENT 44",
	16: "240 CR · RENT 48",
	17: "WARP GATE",
	18: "EVENT DECK",
	19: "260 CR · RENT 52",
	20: "280 CR · RENT 56",
	21: "WARP ±14",
	22: "300 CR · RENT 60",
	23: "320 CR · RENT 64",
	24: "WARP GATE",
	25: "GRANT DECK",
	26: "360 CR · RENT 72",
	27: "400 CR · RENT 80",
};

async function expectReadoutsVisible(page: Page) {
	for (const [indexText, expected] of Object.entries(EXPECTED_READOUTS)) {
		const index = Number(indexText);
		const tile = page.getByTestId(`tile-${index}`);
		const readout = tile.locator(".readout");
		const readoutBox = await readout.boundingBox();
		const tileBox = await tile.boundingBox();
		if (!readoutBox || !tileBox) {
			throw new Error(`tile-${index} readout or tile has no bounding box`);
		}
		expect(readoutBox.height, `tile-${index} readout height`).toBeGreaterThanOrEqual(6);
		await expect(readout).toHaveText(expected);
		expect(readoutBox.y).toBeGreaterThanOrEqual(tileBox.y - 1);
		expect(readoutBox.y + readoutBox.height).toBeLessThanOrEqual(tileBox.y + tileBox.height + 1);
	}
	// No name or readout may be clipped on ANY tile: scroll content must
	// fit inside the rendered box (catches ellipsis and line-clamp cuts).
	const clipped = await page.evaluate(() => {
		const bad: string[] = [];
		for (const tile of document.querySelectorAll<HTMLElement>("[data-testid^='tile-']")) {
			for (const cls of [".name", ".readout"]) {
				const el = tile.querySelector<HTMLElement>(cls);
				if (el && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
					bad.push(
						`${tile.dataset.testid} ${cls} scroll ${el.scrollWidth}x${el.scrollHeight} vs client ${el.clientWidth}x${el.clientHeight}`,
					);
				}
			}
		}
		return bad;
	});
	expect(clipped, "clipped tile names/readouts").toEqual([]);
}

test("ship docks and tile readouts stay visible, before and after a roll", async ({ page }) => {
	const errors = await launch(page, "3,4");
	await expectShipsDocked(page, 0, [0, 1]);
	await expectReadoutsVisible(page);
	await roll(page);
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21");
	await expectShipsDocked(page, 21, [0]);
	await expectReadoutsVisible(page);
	expect(errors).toEqual([]);
});

test("NEW GAME stays inside the viewport on the docked layout", async ({ page }) => {
	const errors = await launch(page, "3,4");
	const viewport = page.viewportSize();
	if (!viewport) throw new Error("no viewport size");
	const newGame = page.getByRole("button", { name: "NEW GAME" });
	await expect(newGame).toBeVisible();
	const box = await newGame.boundingBox();
	if (!box) throw new Error("NEW GAME has no bounding box");
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
	expect(errors).toEqual([]);
});

test("animated roll settles on the wormhole (normal motion)", async ({ page }) => {
	const errors = collectErrors(page);
	await page.goto("/?dice=3,4");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("launch-button").click();
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("roll-button")).toBeEnabled({ timeout: 5000 });
	await expect(page.getByTestId("ship-0")).toHaveAttribute("data-position", "21");
	expect(errors).toEqual([]);
});
