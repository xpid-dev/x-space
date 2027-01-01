import { expect, type Page, test } from "@playwright/test";

async function launch(page: Page, dice: string, count = 2) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await page.goto(`/?dice=${dice}&reduced-motion=1`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`player-count-${count}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	return errors;
}

async function rollAndSettle(page: Page, playerId: number, position: number) {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId(`ship-token-${playerId}`)).toHaveAttribute(
		"data-position",
		String(position),
	);
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
}

async function endTurn(page: Page) {
	await page.getByTestId("end-turn").click();
}

test("setup is first screen; movement wraps past Earth with +200 CR", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,6,6,1,1,3,3");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 24);
	await endTurn(page);
	await rollAndSettle(page, 1, 4);
	await endTurn(page);
	await rollAndSettle(page, 0, 2);
	await expect(page.getByTestId("credits-0")).toContainText("1,700");
	expect(errors).toEqual([]);
});

test("wormhole Alpha warps 7 -> 21", async ({ page }) => {
	const errors = await launch(page, "3,4");
	await rollAndSettle(page, 0, 21);
	expect(errors).toEqual([]);
});

test("wormhole Beta warps 21 -> 7 with Earth payout", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,6,3");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 7);
	await expect(page.getByTestId("credits-0")).toContainText("1,700");
	expect(errors).toEqual([]);
});

test("black hole traps, doubles escape", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,1,1,1,1,2,2");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 14);
	await expect(page.getByTestId("active-status")).toContainText("TRAPPED");
	await endTurn(page);
	await rollAndSettle(page, 1, 4);
	await endTurn(page);
	await rollAndSettle(page, 0, 18);
	expect(errors).toEqual([]);
});

test("black hole voluntary 50 CR escape then roll normally", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,1,1,1,1,1,2");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 14);
	await endTurn(page);
	await rollAndSettle(page, 1, 4);
	await endTurn(page);
	await page.getByTestId("pay-escape").click();
	await expect(page.getByTestId("credits-0")).toContainText("1,450");
	await rollAndSettle(page, 0, 17);
	expect(errors).toEqual([]);
});

test("trapped stay burns the turn and rotates play", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,1,1,1,1,1,2,1,1");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 14);
	await endTurn(page);
	await rollAndSettle(page, 1, 4);
	await endTurn(page);
	// Non-doubles while trapped: stays at 14 and the turn passes automatically.
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("ship-token-0")).toHaveAttribute("data-position", "14");
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await rollAndSettle(page, 1, 6);
	expect(errors).toEqual([]);
});

test("third trapped turn auto-pays 50 CR and escapes", async ({ page }) => {
	const errors = await launch(page, "6,6,1,1,1,1,1,1,1,2,1,1,1,2,1,1,1,2");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 14);
	await endTurn(page);
	await rollAndSettle(page, 1, 4);
	await endTurn(page);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await rollAndSettle(page, 1, 6);
	await endTurn(page);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await rollAndSettle(page, 1, 8);
	await endTurn(page);
	await rollAndSettle(page, 0, 17);
	await expect(page.getByTestId("credits-0")).toContainText("1,450");
	expect(errors).toEqual([]);
});

test("primary actions are visible without scrolling on the initial board", async ({ page }) => {
	const errors = await launch(page, "1,1");
	const viewport = page.viewportSize();
	if (viewport) {
		for (const id of ["roll-dice", "end-turn"]) {
			const box = await page.getByTestId(id).boundingBox();
			expect(box, `${id} must be in the initial viewport`).not.toBeNull();
			if (box) {
				expect(box.y).toBeGreaterThanOrEqual(0);
				expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
			}
		}
	}
	expect(errors).toEqual([]);
});

test("dice settle on the rolled faces under reduced motion", async ({ page }) => {
	const errors = await launch(page, "3,4");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await expect(page.getByTestId("die-0")).toHaveAttribute("data-value", "3");
	await expect(page.getByTestId("die-1")).toHaveAttribute("data-value", "4");
	// Regression: reduced motion used to blank the settle transform, so both
	// cubes always showed face 1 while reporting the real roll.
	await expect(page.getByTestId("die-0")).toHaveAttribute("style", /rotateX\(-90deg\)/);
	await expect(page.getByTestId("die-1")).toHaveAttribute("style", /rotateX\(90deg\)/);
	expect(errors).toEqual([]);
});

test("tile names and prices are not clipped on narrow boards", async ({ page }) => {
	const errors = await launch(page, "1,1");
	const narrow = ((await page.viewportSize())?.width ?? 0) <= 640;
	const violations = await page.evaluate((isNarrow) => {
		const bad: string[] = [];
		for (const tile of document.querySelectorAll<HTMLElement>('[data-testid^="tile-"]')) {
			if (tile.scrollWidth > tile.clientWidth + 1)
				bad.push(
					`${tile.dataset.testid} tile scrollWidth ${tile.scrollWidth} > ${tile.clientWidth}`,
				);
			for (const name of tile.querySelectorAll<HTMLElement>(".name")) {
				if (getComputedStyle(name).display === "none") continue;
				if (name.scrollWidth > name.clientWidth + 1 || name.textContent?.trim() === "") {
					bad.push(`${tile.dataset.testid} name clipped/empty`);
				}
			}
			if (isNarrow && tile.querySelector(".ribbon-price")) {
				const price = tile.querySelector<HTMLElement>(".price-line");
				if (
					price &&
					getComputedStyle(price).display !== "none" &&
					!/\d+ CR/.test(price.textContent ?? "")
				) {
					bad.push(`${tile.dataset.testid} price-line missing price`);
				}
			}
		}
		return bad;
	}, narrow);
	expect(violations).toEqual([]);
	expect(errors).toEqual([]);
});

// Regression (REG-1/QA-1/QA-2): on a phone the deck body must keep real
// height (standings + dice visible without internal scroll) and tile text
// must stay legible (names >=7.5px, prices >=9px), not 6.6px microtype.
test("mobile deck body shows standings and dice; tile text stays legible", async ({ page }) => {
	const viewport = page.viewportSize();
	if ((viewport?.width ?? 0) > 640) return; // mobile-only layout
	const errors = await launch(page, "1,1");
	const audit = await page.evaluate(() => {
		const body = document.querySelector<HTMLElement>(".deck-body");
		const deck = document.querySelector<HTMLElement>('[data-testid="command-deck"]');
		const dice = document.querySelector<HTMLElement>('[data-testid="die-0"]');
		const standings = document.querySelector<HTMLElement>(".standings");
		const problems: string[] = [];
		if (!body || !deck || !dice || !standings) return ["deck parts missing"];
		if (body.clientHeight < 120) problems.push(`deck-body clientHeight ${body.clientHeight} < 120`);
		if (body.scrollHeight > body.clientHeight + 2)
			problems.push(
				`deck-body scrollHeight ${body.scrollHeight} > clientHeight ${body.clientHeight}`,
			);
		// Dice tray and standings must sit inside the visible deck box.
		for (const [label, el] of [
			["dice", dice],
			["standings", standings],
		] as const) {
			const r = el.getBoundingClientRect();
			const d = deck.getBoundingClientRect();
			if (r.top < d.top - 1 || r.bottom > d.bottom + 1) problems.push(`${label} outside deck box`);
		}
		for (const tile of document.querySelectorAll<HTMLElement>('[data-testid^="tile-"]')) {
			const name = tile.querySelector<HTMLElement>(".name");
			if (
				name &&
				getComputedStyle(name).fontSize &&
				parseFloat(getComputedStyle(name).fontSize) < 7.5
			)
				problems.push(`${tile.dataset.testid} name font < 7.5px`);
			const price = tile.querySelector<HTMLElement>(".price-line");
			if (
				price &&
				getComputedStyle(price).display !== "none" &&
				parseFloat(getComputedStyle(price).fontSize) < 9
			)
				problems.push(`${tile.dataset.testid} price font < 9px`);
			if (tile.scrollWidth > tile.clientWidth + 1)
				problems.push(`${tile.dataset.testid} horizontal overflow`);
		}
		return problems;
	});
	expect(audit).toEqual([]);
	expect(errors).toEqual([]);
});

test("three and four player games launch and rotate", async ({ page }) => {
	const errors = await launch(page, "1,2,1,2,1,2,1,2", 4);
	await rollAndSettle(page, 0, 3);
	await endTurn(page);
	await rollAndSettle(page, 1, 3);
	await endTurn(page);
	await rollAndSettle(page, 2, 3);
	await endTurn(page);
	await rollAndSettle(page, 3, 3);
	expect(errors).toEqual([]);
});
