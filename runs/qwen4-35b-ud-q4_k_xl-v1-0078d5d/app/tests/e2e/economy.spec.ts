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
			winner: state.winner,
			pending: state.pending,
			players: state.players.map((p) => ({
				id: p.id,
				credits: p.credits,
				bankrupt: p.bankrupt,
				position: p.position,
			})),
			ownership: state.ownership,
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

async function own(
	page: Page,
	playerIndex: number,
	spaceIndex: number,
	opts?: { mortgaged?: boolean; outposts?: number; starbase?: boolean },
) {
	await page.evaluate(
		({ playerIndex, spaceIndex, opts }) => {
			window.__SPACE_MONOPOLY__.setOwnership(playerIndex, spaceIndex, opts);
		},
		{ playerIndex, spaceIndex, opts },
	);
}

async function setCredits(page: Page, playerIndex: number, credits: number) {
	await page.evaluate(
		({ playerIndex, credits }) => window.__SPACE_MONOPOLY__.setCredits(playerIndex, credits),
		{ playerIndex, credits },
	);
}

function tile(page: Page, index: number) {
	return page.locator(`[data-space-index="${index}"]`);
}

test.describe("Milestone 2 — economy, upgrades & bankruptcy", () => {
	test("buying an unclaimed planet records ownership and deducts credits", async ({ page }) => {
		const { errors } = await loadGame(page);

		// Board: 0 Earth → 5 Mars (100¢) with a 2+3 roll.
		await script(page, 0, 0, [2, 3]);
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("purchase-dialog")).toBeVisible();
		await expect(tile(page, 5)).toHaveAttribute("data-owner", "");
		await page.getByTestId("buy-button").click();

		await expect(tile(page, 5)).toHaveAttribute("data-owner", "0");
		await expect(page.getByTestId("active-credits")).toHaveText("1400¢");
		await expect(page.getByTestId("activity-log")).toContainText("claimed Mars for 100¢");

		const state = await snapshot(page);
		expect(state.players[0].credits).toBe(1400);
		expect(state.ownership["5"]).toEqual({
			owner: 0,
			mortgaged: false,
			outposts: 0,
			starbase: false,
		});

		await page.getByTestId("end-turn-button").click();
		expect(errors).toEqual([]);
	});

	test("passing on a purchase leaves the property unclaimed", async ({ page }) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 0, [2, 3]); // → 5 Mars
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("purchase-dialog")).toBeVisible();
		await page.getByTestId("pass-button").click();

		await expect(tile(page, 5)).toHaveAttribute("data-owner", "");
		await expect(page.getByTestId("active-credits")).toHaveText("1500¢");

		await page.getByTestId("end-turn-button").click();
		const state = await snapshot(page);
		expect(state.currentPlayerIndex).toBe(1);
		expect(state.ownership["5"]).toBeUndefined();

		expect(errors).toEqual([]);
	});

	test("landing on an enemy planet pays base rent to the owner", async ({ page }) => {
		const { errors } = await loadGame(page);

		await own(page, 1, 5); // P1 owns Mars (base rent 10¢)
		await script(page, 0, 0, [2, 3]); // P0 rolls onto Mars
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("purchase-dialog")).toHaveCount(0);
		await expect(page.getByTestId("active-credits")).toHaveText("1490¢");
		await expect(page.getByTestId("activity-log")).toContainText("paid 10¢ rent for Mars to P2");

		const state = await snapshot(page);
		expect(state.players[0].credits).toBe(1490);
		expect(state.players[1].credits).toBe(1510);

		expect(errors).toEqual([]);
	});

	test("System Bonus doubles the rent for a full color pair", async ({ page }) => {
		const { errors } = await loadGame(page);

		await own(page, 1, 5); // Mars
		await own(page, 1, 6); // Phobos → pair bonus (10¢ → 20¢)
		await script(page, 0, 0, [2, 3]);
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("active-credits")).toHaveText("1480¢");
		const state = await snapshot(page);
		expect(state.players[1].credits).toBe(1520);

		expect(errors).toEqual([]);
	});

	test("Galaxy rent scales 25 → 50 as the owner gains a second Galaxy", async ({ page }) => {
		const { errors } = await loadGame(page);

		await own(page, 1, 3); // P1 owns Andromeda only → 25¢
		await script(page, 0, 0, [1, 2]); // P0 rolls onto Andromeda
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("active-credits")).toHaveText("1475¢");

		// Neutral P1 turn (lands on Mercury → pass), back to P0.
		await page.getByTestId("end-turn-button").click();
		await script(page, 1, 0, [1, 1]);
		await page.getByTestId("roll-button").click();
		await expect(page.getByTestId("purchase-dialog")).toBeVisible();
		await page.getByTestId("pass-button").click();
		await page.getByTestId("end-turn-button").click();

		// P1 now also owns Whirlpool → Andromeda rent doubles to 50¢.
		await own(page, 1, 10);
		await script(page, 0, 0, [1, 2]);
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("active-credits")).toHaveText("1425¢");
		const state = await snapshot(page);
		expect(state.players[1].credits).toBe(1575);

		expect(errors).toEqual([]);
	});

	test("building an Outpost on landing shows the icon on the tile", async ({ page }) => {
		const { errors } = await loadGame(page);

		await own(page, 0, 5); // P0 owns Mars (Outpost costs 50¢)
		await script(page, 0, 0, [2, 3]);
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
		await page.getByTestId("build-button").click();

		await expect(tile(page, 5)).toHaveAttribute("data-outposts", "1");
		await expect(tile(page, 5).locator("[data-outpost-icon]")).toHaveCount(1);
		await expect(page.getByTestId("active-credits")).toHaveText("1450¢");

		expect(errors).toEqual([]);
	});

	test("liquidation: mortgage an asset at 50% and settle the debt", async ({ page }) => {
		const { errors } = await loadGame(page);

		await own(page, 1, 5); // P1 owns Mars (rent 10¢)
		await own(page, 0, 22); // P0 owns Pluto (220¢ → mortgage 110¢)
		await setCredits(page, 0, 5); // P0 cannot afford the 10¢ rent

		await script(page, 0, 0, [2, 3]);
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
		await expect(page.getByTestId("liquidation-dialog")).toContainText("owes");
		await expect(page.getByTestId("pay-debt-button")).toBeDisabled();

		await page.getByTestId("mortgage-22").click();
		await expect(page.getByTestId("active-credits")).toHaveText("115¢");
		await expect(page.getByTestId("pay-debt-button")).toBeEnabled();
		await page.getByTestId("pay-debt-button").click();

		await expect(page.getByTestId("liquidation-dialog")).toHaveCount(0);
		await expect(tile(page, 22)).toHaveAttribute("data-mortgaged", "true");

		const state = await snapshot(page);
		expect(state.players[0].credits).toBe(105);
		expect(state.players[1].credits).toBe(1510);
		expect(state.pending).toBeNull();

		expect(errors).toEqual([]);
	});

	test("bankruptcy eliminates the player, transfers credits and shows Victory", async ({
		page,
	}) => {
		const { errors } = await loadGame(page);

		await own(page, 1, 5); // P1 owns Mars
		await setCredits(page, 0, 5); // P0 owes 10¢ rent with 5¢ and no assets

		await script(page, 0, 0, [2, 3]);
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
		await expect(page.getByTestId("mortgage-22")).toHaveCount(0); // nothing to sell
		await page.getByTestId("bankrupt-button").click();

		// Victory: P1 is the last commander standing.
		await expect(page.getByTestId("victory-dialog")).toBeVisible();
		await expect(page.getByTestId("victory-dialog")).toHaveAttribute("data-winner", "1");
		await expect(tile(page, 5)).toHaveAttribute("data-owner", "1"); // P1 keeps Mars

		const state = await snapshot(page);
		expect(state.winner).toBe(1);
		expect(state.players[0].bankrupt).toBe(true);
		expect(state.players[0].credits).toBe(0);
		expect(state.players[1].credits).toBe(1505); // 1500 + 5¢ surrendered
		await expect(page.getByTestId("roll-button")).toHaveCount(0);

		// New game from the Victory modal resets the sector.
		await page.getByTestId("victory-new-game-button").click();
		await expect(page.getByTestId("victory-dialog")).toHaveCount(0);
		const reset = await snapshot(page);
		expect(reset.winner).toBeNull();
		expect(reset.players[0].bankrupt).toBe(false);

		expect(errors).toEqual([]);
	});

	test("bankruptcy releases properties and skips eliminated players (3P)", async ({ page }) => {
		const { errors } = await loadGame(page);

		await page.getByTestId("new-game-3").click();
		await own(page, 0, 5); // P0 owns Mars
		await own(page, 1, 22); // P1 owns Pluto (rent 22¢)
		await setCredits(page, 0, 5); // P0 cannot pay

		await script(page, 0, 20, [1, 1]); // 20 → 22 Pluto
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
		await page.getByTestId("bankrupt-button").click();

		// 3-player game → no victory yet; Mars reverts to unowned.
		await expect(page.getByTestId("victory-dialog")).toHaveCount(0);
		await expect(tile(page, 5)).toHaveAttribute("data-owner", "");
		await expect(page.getByTestId("hud")).toHaveAttribute("data-winner", "");

		const afterBankruptcy = await snapshot(page);
		expect(afterBankruptcy.winner).toBeNull();
		expect(afterBankruptcy.players[0].bankrupt).toBe(true);
		expect(afterBankruptcy.players[1].credits).toBe(1505);

		// Turn order skips the eliminated P0: P1 → P2.
		await page.getByTestId("end-turn-button").click();
		let state = await snapshot(page);
		expect(state.currentPlayerIndex).toBe(1);
		await script(page, 1, 0, [1, 2]); // neutral P1 turn → Mercury, pass
		await page.getByTestId("roll-button").click();
		await page.getByTestId("pass-button").click();
		await page.getByTestId("end-turn-button").click();
		state = await snapshot(page);
		expect(state.currentPlayerIndex).toBe(2);

		expect(errors).toEqual([]);
	});
});
