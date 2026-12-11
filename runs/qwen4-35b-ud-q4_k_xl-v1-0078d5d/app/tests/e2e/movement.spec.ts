import { expect, type Page, test } from "@playwright/test";

interface TrackedErrors {
	errors: string[];
}

function trackErrors(page: Page): TrackedErrors {
	const tracked: TrackedErrors = { errors: [] };
	page.on("pageerror", (err) => tracked.errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") tracked.errors.push(msg.text());
	});
	return tracked;
}

async function loadGame(page: Page): Promise<TrackedErrors> {
	const tracked = trackErrors(page);
	await page.goto("/");
	await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);
	await expect(page.getByTestId("game-board")).toBeVisible();
	return tracked;
}

function snapshot(page: Page) {
	return page.evaluate(() => {
		const state = window.__SPACE_MONOPOLY__.getState();
		return {
			currentPlayerIndex: state.currentPlayerIndex,
			phase: state.phase,
			players: state.players.map((p) => ({
				id: p.id,
				position: p.position,
				credits: p.credits,
				inBlackHole: p.inBlackHole,
				blackHoleTurns: p.blackHoleTurns,
			})),
		};
	});
}

async function script(page: Page, playerIndex: number, position: number, dice: number[]) {
	await page.evaluate(
		({ playerIndex, position, dice }) => {
			window.__SPACE_MONOPOLY__.teleport(playerIndex, position);
			window.__SPACE_MONOPOLY__.setDiceQueue(dice);
		},
		{ playerIndex, position, dice },
	);
}

function tile(page: Page, index: number) {
	return page.locator(`[data-space-index="${index}"]`);
}

/** Dismiss the (now mandatory) purchase prompt after landing on an unowned space. */
async function passOffer(page: Page) {
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("pass-button").click();
}

test.describe("movement, wrap-around, wormholes & Black Hole", () => {
	test("basic movement places the ship and hands over the turn", async ({ page }) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 0, [1, 2]);
		await page.getByTestId("roll-button").click();

		await expect(tile(page, 3)).toHaveAttribute("data-players", "0");
		await expect(tile(page, 3)).toHaveAttribute("data-space-name", "Andromeda");
		await expect(page.getByTestId("hud")).toHaveAttribute("data-dice", "1-2");
		await expect(page.getByTestId("hud")).toHaveAttribute("data-phase", "end");

		await passOffer(page); // Andromeda is unclaimed — decline to keep the POC neutral
		await page.getByTestId("end-turn-button").click();
		const state = await snapshot(page);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.phase).toBe("roll");
		expect(state.players[0].credits).toBe(1500);

		expect(errors).toEqual([]);
	});

	test("wraps around the board and collects the Earth Mission Grant", async ({ page }) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 26, [1, 3]); // 26 + 4 → 2, passing Earth
		await page.getByTestId("roll-button").click();

		await expect(tile(page, 2)).toHaveAttribute("data-players", "0");
		await expect(page.getByTestId("active-credits")).toHaveText("1700¢");
		const state = await snapshot(page);
		expect(state.players[0].position).toBe(2);

		expect(errors).toEqual([]);
	});

	test("Wormhole Alpha (7) warps the ship to Wormhole Beta (21)", async ({ page }) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 5, [1, 1]); // 5 + 2 → 7 → warp to 21 (no Earth wrap)
		await page.getByTestId("roll-button").click();

		await expect(tile(page, 21)).toHaveAttribute("data-players", "0");
		await expect(tile(page, 7)).toHaveAttribute("data-players", "");
		await expect(page.getByTestId("active-credits")).toHaveText("1500¢");

		expect(errors).toEqual([]);
	});

	test("Wormhole Beta (21) warps to Wormhole Alpha (7) past Earth (+200¢)", async ({ page }) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 19, [1, 1]); // 19 + 2 → 21 → warp to 7 passing Earth
		await page.getByTestId("roll-button").click();

		await expect(tile(page, 7)).toHaveAttribute("data-players", "0");
		await expect(page.getByTestId("active-credits")).toHaveText("1700¢");

		expect(errors).toEqual([]);
	});

	test("Black Hole traps the ship; doubles escape and moves it", async ({ page }) => {
		const { errors } = await loadGame(page);

		// Trap player 0: 12 + 2 → 14.
		await script(page, 0, 12, [1, 1]);
		await page.getByTestId("roll-button").click();
		await expect(tile(page, 14)).toHaveAttribute("data-players", "0");
		await expect(tile(page, 14)).toHaveAttribute("data-in-black-hole", "true");
		await expect(page.getByText("Event Horizon", { exact: true })).toBeVisible();
		await expect(page.getByTestId("active-credits")).toHaveText("1500¢");

		// Cycle back around to player 0.
		await page.getByTestId("end-turn-button").click();
		await script(page, 1, 0, [1, 2]);
		await page.getByTestId("roll-button").click();
		await passOffer(page); // P1 lands on unclaimed Andromeda
		await page.getByTestId("end-turn-button").click();

		// Doubles 1+1 frees the ship and moves it 2 spaces to 16 (Europa).
		await script(page, 0, 14, [1, 1]);
		await page.getByTestId("roll-button").click();
		await expect(tile(page, 16)).toHaveAttribute("data-players", "0");
		const state = await snapshot(page);
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].position).toBe(16);

		expect(errors).toEqual([]);
	});

	test("Black Hole paid escape: fuel button frees the ship to roll the same turn", async ({
		page,
	}) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 12, [1, 1]); // trap on 14
		await page.getByTestId("roll-button").click();
		await page.getByTestId("end-turn-button").click(); // trap ends the turn

		// Opponent plays; on P0's next turn (still trapped) the fuel button appears.
		await script(page, 1, 0, [1, 2]);
		await page.getByTestId("roll-button").click();
		await passOffer(page);
		await page.getByTestId("end-turn-button").click();

		await expect(page.getByTestId("pay-fuel-button")).toBeVisible();

		await page.getByTestId("pay-fuel-button").click();
		await expect(page.getByTestId("active-credits")).toHaveText("1400¢");
		await expect(page.getByText("Event Horizon", { exact: true })).toHaveCount(0);
		await expect(page.getByTestId("roll-button")).toBeVisible(); // can still roll this turn

		await page.evaluate(() => window.__SPACE_MONOPOLY__.setDiceQueue([1, 1]));
		await page.getByTestId("roll-button").click();
		await expect(tile(page, 16)).toHaveAttribute("data-players", "0"); // 14 + 2 → Europa

		expect(errors).toEqual([]);
	});

	test("Black Hole auto-pays fuel after 3 failed escape attempts", async ({ page }) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 12, [1, 1]); // trap on 14
		await page.getByTestId("roll-button").click();
		await page.getByTestId("end-turn-button").click(); // → P1

		// Two neutral opponent turns, each followed by a failed escape roll for P0.
		for (const failDice of [
			[2, 3],
			[4, 5],
		]) {
			await script(page, 1, 0, [1, 2]); // P1 plays neutrally
			await page.getByTestId("roll-button").click();
			await passOffer(page);
			await page.getByTestId("end-turn-button").click(); // → P0
			await script(page, 0, 14, failDice);
			await page.getByTestId("roll-button").click();
			await page.getByTestId("end-turn-button").click(); // → P1
		}

		// Back to P0 for the third failed attempt.
		await script(page, 1, 0, [1, 2]);
		await page.getByTestId("roll-button").click();
		await passOffer(page);
		await page.getByTestId("end-turn-button").click(); // → P0

		const before = await snapshot(page);
		expect(before.players[0].blackHoleTurns).toBe(2);
		expect(before.players[0].inBlackHole).toBe(true);

		await script(page, 0, 14, [2, 4]); // third failure → forced fuel payment
		await page.getByTestId("roll-button").click();

		const state = await snapshot(page);
		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].credits).toBe(1400);
		expect(state.players[0].position).toBe(14);
		await expect(page.getByTestId("active-credits")).toHaveText("1400¢");

		expect(errors).toEqual([]);
	});

	test("supports 3 and 4 player rotation in the browser", async ({ page }) => {
		const { errors } = await loadGame(page);

		for (const count of [3, 4] as const) {
			await page.getByTestId(`new-game-${count}`).click();
			const state = await snapshot(page);
			expect(state.players).toHaveLength(count);
		}

		expect(errors).toEqual([]);
	});
});
