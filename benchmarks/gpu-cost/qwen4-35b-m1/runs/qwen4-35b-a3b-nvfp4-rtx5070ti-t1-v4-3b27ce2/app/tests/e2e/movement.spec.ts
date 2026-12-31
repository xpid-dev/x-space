import { expect, type Page, test } from "@playwright/test";

/**
 * Movement E2E — verifies the settled board state after choreographed turns.
 * Deterministic setup goes through the typed `window.__XSPACE__` seam (never
 * monkey-patched Math.random); every assertion waits on an observable settled
 * DOM attribute (web-first), never a blind sleep.
 */

function trackErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function requireSeam(page: Page): Promise<void> {
	const installed = await page.evaluate(() => Boolean(window.__XSPACE__));
	expect(installed, "window.__XSPACE__ seam must be installed").toBe(true);
}

async function launchTwoPlayers(page: Page): Promise<void> {
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await requireSeam(page);
	await page.getByTestId("fleet-count-2").click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("command-deck")).toBeVisible();
}

/** Settle any running choreography, then wait for a ship's docked token position. */
async function settledPosition(page: Page, playerId: string): Promise<number> {
	await page.evaluate(() => window.__XSPACE__?.settle());
	const token = page.locator(`[data-player-id="${playerId}"][data-docked="true"]`);
	await expect(token).toHaveAttribute("data-pos", /^\d{1,2}$/);
	const raw = await token.getAttribute("data-pos");
	return Number(raw ?? "-1");
}

test.describe("movement & special spaces", () => {
	test("setup screen is the entry point and launches a 2-player match", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);
		await expect(page.getByTestId("active-callsign")).toHaveText("VANGUARD-1");
		await expect(page.getByTestId("standing-p2")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("rolls move the ship and settle on the rolled sector", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);

		await page.evaluate(() => window.__XSPACE__?.setNextDice(2, 3));
		await page.getByTestId("roll-dice").click();
		// Mid-flight the deck locks into its busy state; the CTA swaps out.
		await expect(page.getByTestId("deck-busy")).toBeDisabled();
		expect(await settledPosition(page, "p1")).toBe(5);
		await expect(page.getByTestId("end-turn")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("wrap-around from 26 pays the Earth Mission Grant", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);

		await page.evaluate(() => window.__XSPACE__?.place("p1", 26));
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 3)); // 26 + 4 → wraps to 2
		await page.getByTestId("roll-dice").click();
		expect(await settledPosition(page, "p1")).toBe(2);
		const credits = await page.evaluate(() => window.__XSPACE__?.state()?.players[0]?.credits);
		expect(credits).toBe(1700);
		expect(errors).toEqual([]);
	});

	test("Wormhole Alpha (7) warps forward to 21 with no payout", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);

		await page.evaluate(() => window.__XSPACE__?.setNextDice(3, 4)); // 0 + 7 → Alpha
		await page.getByTestId("roll-dice").click();
		expect(await settledPosition(page, "p1")).toBe(21);
		const credits = await page.evaluate(() => window.__XSPACE__?.state()?.players[0]?.credits);
		expect(credits).toBe(1500);
		expect(errors).toEqual([]);
	});

	test("Wormhole Beta (21) warps to 7 crossing Earth (+200) without chaining", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);

		await page.evaluate(() => window.__XSPACE__?.place("p1", 19));
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 1)); // 19 + 2 → 21 → warp 7
		await page.getByTestId("roll-dice").click();
		expect(await settledPosition(page, "p1")).toBe(7);
		const credits = await page.evaluate(() => window.__XSPACE__?.state()?.players[0]?.credits);
		expect(credits).toBe(1700);
		expect(errors).toEqual([]);
	});

	test("Black Hole traps, then doubles frees the ship", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);

		// Land on 14 → trapped.
		await page.evaluate(() => window.__XSPACE__?.place("p1", 12));
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 1));
		await page.getByTestId("roll-dice").click();
		expect(await settledPosition(page, "p1")).toBe(14);
		await expect(page.getByTestId("bh-badge-p1")).toBeVisible();

		// Pass command around until p1 is trapped again.
		await page.evaluate(() => window.__XSPACE__?.endTurn());
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 2));
		await page.evaluate(() => window.__XSPACE__?.roll());
		await page.evaluate(() => window.__XSPACE__?.settle());
		await page.evaluate(() => window.__XSPACE__?.endTurn());

		// Trapped roll: doubles escapes and moves.
		await expect(page.getByTestId("pay-fuel")).toBeVisible();
		await page.evaluate(() => window.__XSPACE__?.setNextDice(3, 3));
		await page.getByTestId("roll-dice").click();
		expect(await settledPosition(page, "p1")).toBe(20);
		await expect(page.getByTestId("bh-badge-p1")).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("Black Hole voluntary fuel burn escapes at a 50 CR cost", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);

		await page.evaluate(() => window.__XSPACE__?.place("p1", 12));
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 1));
		await page.getByTestId("roll-dice").click();
		expect(await settledPosition(page, "p1")).toBe(14);

		await page.evaluate(() => window.__XSPACE__?.endTurn());
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 2));
		await page.evaluate(() => window.__XSPACE__?.roll());
		await page.evaluate(() => window.__XSPACE__?.settle());
		await page.evaluate(() => window.__XSPACE__?.endTurn());

		await page.getByTestId("pay-fuel").click();
		const state = await page.evaluate(() => window.__XSPACE__?.state());
		expect(state?.players[0]?.credits).toBe(1450);
		expect(state?.players[0]?.inBlackHole).toBe(false);
		await expect(page.getByTestId("bh-badge-p1")).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("third trapped turn auto-burns fuel", async ({ page }) => {
		const errors = trackErrors(page);
		await launchTwoPlayers(page);

		await page.evaluate(() => window.__XSPACE__?.place("p1", 12));
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 1));
		await page.getByTestId("roll-dice").click();
		expect(await settledPosition(page, "p1")).toBe(14);

		// p1's capture turn ends; hand command around so p1 reaches trapped-roll.
		await page.evaluate(() => window.__XSPACE__?.endTurn()); // p1 → p2
		await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 2));
		await page.evaluate(() => window.__XSPACE__?.roll()); // p2 flies
		await page.evaluate(() => window.__XSPACE__?.settle());
		await page.evaluate(() => window.__XSPACE__?.endTurn()); // p2 → p1 (trapped-roll)

		// p1's trapped turns 1 and 2 (non-doubles), interleaved with p2 turns.
		const trappedRolls: readonly (readonly [number, number])[] = [
			[2, 3],
			[4, 5],
		];
		for (const [d1, d2] of trappedRolls) {
			await page.evaluate(([a, b]) => window.__XSPACE__?.setNextDice(a, b), [d1, d2] as const);
			await page.evaluate(() => window.__XSPACE__?.roll()); // p1 trapped roll
			await page.evaluate(() => window.__XSPACE__?.settle());
			await page.evaluate(() => window.__XSPACE__?.endTurn()); // p1 → p2
			await page.evaluate(() => window.__XSPACE__?.setNextDice(1, 2));
			await page.evaluate(() => window.__XSPACE__?.roll()); // p2 flies
			await page.evaluate(() => window.__XSPACE__?.settle());
			await page.evaluate(() => window.__XSPACE__?.endTurn()); // p2 → p1 (trapped)
		}
		// p1 is on trapped turn 2; roll a third non-doubles → auto-pay.
		const before = await page.evaluate(
			() => window.__XSPACE__?.state()?.players[0]?.blackHoleTurns,
		);
		expect(before).toBe(2);
		await page.evaluate(() => window.__XSPACE__?.setNextDice(2, 4));
		await page.evaluate(() => window.__XSPACE__?.roll());
		await page.evaluate(() => window.__XSPACE__?.settle());
		const state = await page.evaluate(() => window.__XSPACE__?.state());
		expect(state?.players[0]?.credits).toBe(1450);
		expect(state?.players[0]?.inBlackHole).toBe(false);
		expect(errors).toEqual([]);
	});

	test("reduced motion collapses choreography to instant settled state", async ({ page }) => {
		const errors = trackErrors(page);
		await page.emulateMedia({ reducedMotion: "reduce" });
		await launchTwoPlayers(page);

		await page.evaluate(() => window.__XSPACE__?.setNextDice(2, 3));
		await page.getByTestId("roll-dice").click();
		// With reduced motion there is no flight to wait on: the token must be
		// docked at the new sector immediately. Assert WITHOUT settle() so a
		// hiddenDockedId leak (vanishing ship) cannot be masked.
		const token = page.locator('[data-player-id="p1"][data-docked="true"]');
		await expect(token).toHaveAttribute("data-pos", "5");
		const busy = await page.evaluate(() => window.__XSPACE__?.isBusy());
		expect(busy).toBe(false);
		expect(errors).toEqual([]);
	});
});
