import { expect, type Page, test } from "@playwright/test";

interface SettledState {
	players: {
		id: string;
		callsign: string;
		position: number;
		credits: number;
		inBlackHole: boolean;
	}[];
	currentPlayerIndex: number;
	hasRolled: boolean;
	lastMove: {
		playerId: string;
		dice: readonly [number, number] | null;
		from: number;
		to: number;
		warpedFrom: number | null;
		outcome: string;
	} | null;
}

async function getState(page: Page): Promise<SettledState> {
	return page.evaluate(() => {
		const state = window.__xspaceTest?.getState();
		if (!state) throw new Error("E2E test seam unavailable");
		return state as unknown as SettledState;
	});
}

async function launch(page: Page) {
	await page.goto("/?e2e=1");
	await expect(page.getByTestId("launch-mission")).toBeVisible();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("roll-dice")).toBeVisible();
}

/** Set dice, roll, wait for choreography to settle, then end the turn. */
async function rollAndEnd(page: Page, d1: number, d2: number) {
	await page.evaluate((dice) => window.__xspaceTest?.setNextDice(dice), [d1, d2] as const);
	await page.getByTestId("roll-dice").click();
	await expect.poll(async () => (await getState(page)).hasRolled, { timeout: 10_000 }).toBe(true);
	// Wait for the view-layer choreography to finish (busy clears).
	await expect(page.getByTestId("end-turn")).toBeEnabled({ timeout: 10_000 });
	await page.getByTestId("end-turn").click();
	await expect.poll(async () => (await getState(page)).hasRolled, { timeout: 5_000 }).toBe(false);
}

async function rollOnly(page: Page, d1: number, d2: number) {
	await page.evaluate((dice) => window.__xspaceTest?.setNextDice(dice), [d1, d2] as const);
	await page.getByTestId("roll-dice").click();
	await expect.poll(async () => (await getState(page)).hasRolled, { timeout: 10_000 }).toBe(true);
	await expect(page.getByTestId("end-turn")).toBeEnabled({ timeout: 10_000 });
}

async function expectPlayerAt(page: Page, playerId: string, position: number) {
	await expect
		.poll(async () => (await getState(page)).players.find((p) => p.id === playerId)?.position, {
			timeout: 10_000,
		})
		.toBe(position);
	const player = (await getState(page)).players.find((p) => p.id === playerId);
	expect(player?.callsign).toBeTruthy();
	// Settled DOM token position, not just engine state: the player's own
	// ShipToken must be rendered inside the destination tile (a bare tile
	// text match cannot catch stacked/empty cells from bad ring geometry).
	const tile = page.locator(`[data-index="${position}"]`);
	const token = tile.getByRole("img", { name: new RegExp(`^${player?.callsign} at `) });
	await expect(token).toHaveCount(1, { timeout: 5_000 });
	await expect(token).toBeVisible({ timeout: 5_000 });
}

test("setup is the first screen and movement wraps with an Earth payout", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await launch(page);
	// P1: 12 → 12, P2: 2, P1: 12 → 24, P2: 2, P1: 2 → 26, P2: 2, P1: 4 → 2 (+200)
	await rollAndEnd(page, 6, 6);
	await rollAndEnd(page, 1, 1);
	await rollAndEnd(page, 6, 6);
	await rollAndEnd(page, 1, 1);
	await rollAndEnd(page, 1, 1);
	await rollAndEnd(page, 1, 1);
	await rollOnly(page, 2, 2);

	const state = await getState(page);
	expect(state.players[0]?.position).toBe(2);
	expect(state.players[0]?.credits).toBe(1700);
	expect(state.lastMove).toMatchObject({ from: 26, to: 2, outcome: "moved" });
	await expectPlayerAt(page, "p1", 2);
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 → 21 and Wormhole Beta warps 21 → 7 with +200", async ({ page }) => {
	await launch(page);
	await rollOnly(page, 3, 4); // P1: 0 + 7 → warp to 21, no Earth credit
	let state = await getState(page);
	expect(state.players[0]?.position).toBe(21);
	expect(state.players[0]?.credits).toBe(1500);
	expect(state.lastMove?.warpedFrom).toBe(7);
	await page.getByTestId("end-turn").click();

	await rollAndEnd(page, 1, 1); // P2 → 2
	await rollAndEnd(page, 6, 6); // P1: 21 + 12 → 5, passes Earth (+200)
	await rollAndEnd(page, 1, 1); // P2 → 4
	await rollAndEnd(page, 6, 6); // P1: 5 + 12 → 17
	await rollAndEnd(page, 1, 1); // P2 → 6
	await rollOnly(page, 2, 2); // P1: 17 + 4 → 21 → warp to 7 (+200)
	state = await getState(page);
	expect(state.players[0]?.position).toBe(7);
	expect(state.players[0]?.credits).toBe(1900);
	expect(state.lastMove?.warpedFrom).toBe(21);
	await expectPlayerAt(page, "p1", 7);
});

test("Black Hole traps, holds non-doubles, and doubles escape", async ({ page }) => {
	await launch(page);
	await rollAndEnd(page, 6, 6); // P1 → 12
	await rollAndEnd(page, 1, 1); // P2 → 2
	await rollAndEnd(page, 1, 1); // P1 → 14, trapped
	let state = await getState(page);
	expect(state.players[0]?.inBlackHole).toBe(true);

	await rollAndEnd(page, 1, 1); // P2 → 4
	await rollOnly(page, 1, 2); // P1 trapped, non-doubles → stay
	state = await getState(page);
	expect(state.players[0]?.inBlackHole).toBe(true);
	expect(state.players[0]?.position).toBe(14);
	await page.getByTestId("end-turn").click();
	await rollAndEnd(page, 1, 1); // P2 → 6

	await rollOnly(page, 3, 3); // doubles → escape, 14 + 6 → 20
	state = await getState(page);
	expect(state.players[0]?.inBlackHole).toBe(false);
	expect(state.players[0]?.position).toBe(20);
	expect(state.players[0]?.credits).toBe(1500);
	await expectPlayerAt(page, "p1", 20);
});

test("renders all 28 tiles exactly once, with corners at 0/7/14/21", async ({ page }) => {
	await launch(page);
	const tiles = page.locator("[data-index]");
	await expect(tiles).toHaveCount(28);
	const indices = (
		await tiles.evaluateAll((els) => els.map((el) => el.getAttribute("data-index")))
	).sort((a, b) => Number(a) - Number(b));
	expect(indices).toEqual(Array.from({ length: 28 }, (_, i) => String(i)));
	await expect(page.locator('[data-index="14"]')).toContainText("Black Hole");
	await expect(page.locator('[data-index="21"]')).toContainText("Wormhole Beta");
	await expect(page.locator('[data-index="22"]')).toContainText("Pluto");
	// Starting ship token must be inside Earth (index 0), not merely in engine state.
	await expectPlayerAt(page, "p1", 0);
});

test("Black Hole manual fuel escape costs 50 CR and keeps the turn", async ({ page }) => {
	await launch(page);
	await rollAndEnd(page, 6, 6);
	await rollAndEnd(page, 1, 1);
	await rollAndEnd(page, 1, 1); // P1 trapped
	await rollAndEnd(page, 1, 1); // P2 → 4

	await expect(page.getByTestId("pay-escape")).toBeVisible();
	await page.getByTestId("pay-escape").click();
	let state = await getState(page);
	expect(state.players[0]?.inBlackHole).toBe(false);
	expect(state.players[0]?.credits).toBe(1450);
	expect(state.hasRolled).toBe(false);
	expect(state.currentPlayerIndex).toBe(0);

	await rollOnly(page, 2, 2); // P1: 14 + 4 → 18
	state = await getState(page);
	expect(state.players[0]?.position).toBe(18);
	await expectPlayerAt(page, "p1", 18);
});
