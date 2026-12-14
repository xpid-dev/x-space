/**
 * Milestone 1 E2E — exercise the full path from the Setup screen, asserting
 * settled token positions (never blind sleeps) via the ?test=1 seam.
 *
 * Coverage: match launch, ship movement, Earth wrap-around, both wormholes,
 * Black Hole trap + both escape paths (stay/pay fuel).
 */
import { expect, type Page, test } from "@playwright/test";
import {
	endTurnAndSettle,
	rollAndSettle,
	seamState,
	setDice,
	setPosition,
	waitForSeam,
} from "./seam-helper";

function watchErrors(page: Page) {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchMatch(page: Page, players: 2 | 3 | 4) {
	await page.goto("/?test=1");
	await page.waitForSelector("main", { state: "visible" });
	await page.getByRole("radio", { name: new RegExp(`${players} Ships`) }).click();
	await page.getByRole("button", { name: `Start the match with ${players} players` }).click();
	await waitForSeam(page);
}

async function tokenAt(page: Page, playerIndex: number): Promise<string | null> {
	const locator = page.getByTestId(`ship-token-${playerIndex}`);
	await expect(locator).toBeVisible();
	return locator.getAttribute("data-pos");
}

test.describe("space monopoly game", () => {
	test("launches from the Setup screen and renders the board", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		// Board renders the 28 spaces (4 corners + 24 edges + center HUD void).
		await expect(page.getByTestId("board")).toBeVisible();
		await expect(page.getByTestId("center-hud")).toBeVisible();

		// Tokens start at Earth (position 0).
		await expect(page.getByTestId("ship-token-0")).toHaveAttribute("data-pos", "0");
		await expect(page.getByTestId("ship-token-1")).toHaveAttribute("data-pos", "0");

		const state = await seamState(page);
		expect(state.players.length).toBe(2);
		expect(state.players.map((p) => p.position)).toEqual([0, 0]);

		expect(errors).toEqual([]);
	});

	test("moves the ship with deterministic dice and animates without console errors", async ({
		page,
	}) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		await setPosition(page, 0, 2);
		await setDice(page, 1, 2); // total 3 → land on 5

		const state = await rollAndSettle(page);

		expect(state.players[0].position).toBe(5);
		expect(await tokenAt(page, 0)).toBe("5");

		expect(errors).toEqual([]);
	});

	test("wraps around Earth, granting the mission grant (+200)", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		await setPosition(page, 0, 26);
		await setDice(page, 1, 1); // total 2 → 27 → 0 (Earth grant)

		const state = await rollAndSettle(page);

		expect(state.players[0].position).toBe(0);
		expect(state.players[0].credits).toBe(1500 + 200);
		expect(state.players[0].inBlackHole).toBe(false);
		expect(await tokenAt(page, 0)).toBe("0");

		expect(errors).toEqual([]);
	});

	test("warps Alpha (dock 7) through to 21 and lands on Earth-adjacent space", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		await setPosition(page, 0, 5);
		await setDice(page, 1, 1); // total 2 → land on 7 → warp 14 → 21

		const state = await rollAndSettle(page);

		expect(state.players[0].position).toBe(21);
		expect(await tokenAt(page, 0)).toBe("21");
		// The ship warps THROUGH Earth (7 → 8...21) — no Earth grant on warp path.
		expect(state.players[0].credits).toBe(1500);

		expect(errors).toEqual([]);
	});

	test("warps Beta (dock 21) through to 7", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		await setPosition(page, 0, 19);
		await setDice(page, 1, 1); // total 2 → land on 21 → warp 14 → 7

		const state = await rollAndSettle(page);

		expect(state.players[0].position).toBe(7);
		expect(await tokenAt(page, 0)).toBe("7");

		expect(errors).toEqual([]);
	});

	test("traps the ship in the Black Hole and offers the fuel choice", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		await setPosition(page, 0, 12);
		await setDice(page, 1, 1); // total 2 → land on 14 → trapped

		const state = await rollAndSettle(page);

		expect(state.players[0].position).toBe(14);
		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.players[0].blackHoleTurns).toBe(1);
		expect(state.awaitingEscape?.playerId).toBe(0);
		expect(state.awaitingEscape?.canAfford).toBe(true);
		expect(state.awaitingEscape?.moveTotal).toBe(2);

		// The HUD offers the escape choice, not a roll button.
		await expect(page.getByRole("button", { name: "Pay Fuel (150 Cr)" })).toBeVisible();
		await expect(page.getByRole("button", { name: "Stay Trapped" })).toBeVisible();

		expect(errors).toEqual([]);
	});

	test("pay-fuel escapes the Black Hole and moves by the rolled total", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		await setPosition(page, 0, 12);
		await setDice(page, 1, 1);
		await rollAndSettle(page);

		await page.getByRole("button", { name: "Pay Fuel (150 Cr)" }).click();

		await page.waitForFunction(() => !window.__SPACE_MONOPOLY__?.isAnimating());
		const state = await seamState(page);

		expect(state.players[0].inBlackHole).toBe(false);
		expect(state.players[0].position).toBe(16); // 14 + 2
		expect(state.players[0].credits).toBe(1500 - 150);
		expect(state.awaitingEscape).toBeNull();
		expect(await tokenAt(page, 0)).toBe("16");

		expect(errors).toEqual([]);
	});

	test("stay-trapped ends the turn without moving; the player stays put", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		await setPosition(page, 0, 12);
		await setDice(page, 1, 1);
		await rollAndSettle(page);

		await page.getByRole("button", { name: "Stay Trapped" }).click();

		await page.waitForFunction(() => !window.__SPACE_MONOPOLY__?.isAnimating());
		const state = await seamState(page);

		expect(state.players[0].inBlackHole).toBe(true);
		expect(state.players[0].position).toBe(14);
		expect(state.currentPlayerIndex).toBe(1); // turn rotated
		expect(state.awaitingEscape).toBeNull();

		expect(errors).toEqual([]);
	});

	test("end turn rotates the active player and advances the turn counter", async ({ page }) => {
		const errors = watchErrors(page);

		await launchMatch(page, 2);

		const before = await seamState(page);
		expect(before.currentPlayerIndex).toBe(0);

		await endTurnAndSettle(page);

		const after = await seamState(page);
		expect(after.currentPlayerIndex).toBe(1);
		expect(after.turnNumber).toBe(2);

		expect(errors).toEqual([]);
	});
});
