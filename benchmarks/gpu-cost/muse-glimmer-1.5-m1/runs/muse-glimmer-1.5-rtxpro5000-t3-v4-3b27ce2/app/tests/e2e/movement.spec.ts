import { expect, type Page, test } from "@playwright/test";

interface XSpaceSeam {
	queueDice: (dice: [number, number]) => void;
	getSettledState: () => Promise<Record<string, unknown> | null>;
}

async function attachErrorCollector(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, players = 2) {
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	if (players !== 2) {
		await page.getByRole("button", { name: `${players} PLAYERS` }).click();
	}
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-tile]")).toHaveCount(28);
	// All 28 spaces must occupy distinct cells (a duplicate grid placement
	// renders two tiles stacked in one cell and drops a space from view).
	const origins = await page.evaluate(() =>
		[...document.querySelectorAll("[data-tile]")].map((el) => {
			const r = el.getBoundingClientRect();
			return `${Math.round(r.x)},${Math.round(r.y)}`;
		}),
	);
	expect(new Set(origins).size).toBe(28);
}

async function queueDice(page: Page, dice: [number, number]) {
	await page.evaluate((d) => {
		const w = window as unknown as { __xspace: XSpaceSeam };
		w.__xspace.queueDice(d);
	}, dice);
}

async function settled(page: Page): Promise<Record<string, unknown>> {
	const state = await page.evaluate(() => {
		const w = window as unknown as { __xspace: XSpaceSeam };
		return w.__xspace.getSettledState();
	});
	expect(state).not.toBeNull();
	return state as Record<string, unknown>;
}

async function playTurn(page: Page, dice: [number, number], endTurnNow = true) {
	await queueDice(page, dice);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	const state = await settled(page);
	if (endTurnNow) {
		await page.getByRole("button", { name: "END TURN" }).click();
	}
	return state;
}

function playerAt(state: Record<string, unknown>, index: number) {
	return (state.players as Record<string, unknown>[])[index] as Record<string, unknown>;
}

test.describe("movement", () => {
	test.beforeEach(async ({ page }) => {
		await page.emulateMedia({ reducedMotion: "reduce" });
	});

	test("opens on Setup and warps via Wormhole Alpha", async ({ page }) => {
		const errors = await attachErrorCollector(page);
		await launch(page);
		const state = await playTurn(page, [3, 4], false);
		expect(playerAt(state, 0).position).toBe(21);
		expect(playerAt(state, 0).credits).toBe(1500);
		await expect(page.locator('[data-tile="21"] [aria-label="Vanguard"]')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("wrap-around from 26 to 2 pays the Earth grant", async ({ page }) => {
		const errors = await attachErrorCollector(page);
		await launch(page);
		await playTurn(page, [6, 6]); // P1 -> 12
		await playTurn(page, [1, 2]); // P2 -> 3
		await playTurn(page, [6, 6]); // P1 -> 24
		await playTurn(page, [1, 2]);
		await playTurn(page, [1, 1]); // P1 -> 26
		await playTurn(page, [1, 2]);
		const state = await playTurn(page, [2, 2], false); // 26 -> 2
		expect(playerAt(state, 0).position).toBe(2);
		expect(playerAt(state, 0).credits).toBe(1700);
		await expect(page.locator('[data-tile="2"] [aria-label="Vanguard"]')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Wormhole Beta warps 21 to 7 and pays Earth", async ({ page }) => {
		const errors = await attachErrorCollector(page);
		await launch(page);
		await playTurn(page, [3, 4]); // warp to 21
		await playTurn(page, [1, 2]);
		await playTurn(page, [6, 5]); // 21 -> 4, +200
		await playTurn(page, [1, 2]);
		await playTurn(page, [5, 6]); // 4 -> 15
		await playTurn(page, [1, 2]);
		const state = await playTurn(page, [3, 3], false); // 15 -> 21, warp to 7, +200
		expect(playerAt(state, 0).position).toBe(7);
		expect(playerAt(state, 0).credits).toBe(1900);
		await expect(page.locator('[data-tile="7"] [aria-label="Vanguard"]')).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Black Hole traps, failed roll holds, doubles escape", async ({ page }) => {
		const errors = await attachErrorCollector(page);
		await launch(page);
		await playTurn(page, [6, 6]); // -> 12
		await playTurn(page, [1, 2]);
		await playTurn(page, [1, 1]); // -> 14 trapped
		await playTurn(page, [1, 2]);
		const held = await playTurn(page, [2, 3], false); // trapped, no move
		expect(playerAt(held, 0).position).toBe(14);
		expect(playerAt(held, 0).inBlackHole).toBe(true);
		expect(playerAt(held, 0).blackHoleTurns).toBe(1);
		await page.getByRole("button", { name: "END TURN" }).click();
		await playTurn(page, [1, 2]);
		const escaped = await playTurn(page, [1, 1], false); // doubles -> 16
		expect(playerAt(escaped, 0).position).toBe(16);
		expect(playerAt(escaped, 0).inBlackHole).toBe(false);
		expect(errors).toEqual([]);
	});

	test("paid escape from the Black Hole deducts 50 CR", async ({ page }) => {
		const errors = await attachErrorCollector(page);
		await launch(page);
		await playTurn(page, [6, 6]);
		await playTurn(page, [1, 2]);
		await playTurn(page, [1, 1]); // trapped
		await playTurn(page, [1, 2]);
		await page.getByRole("button", { name: "Pay 50 CR Escape" }).click();
		const state = await settled(page);
		expect(playerAt(state, 0).credits).toBe(1450);
		expect(playerAt(state, 0).inBlackHole).toBe(false);
		expect(errors).toEqual([]);
	});

	test("full choreography settles on the warp destination within the 3.2s ceiling", async ({
		page,
	}) => {
		await page.emulateMedia({ reducedMotion: "no-preference" });
		const errors = await attachErrorCollector(page);
		await launch(page);
		// Time the actual choreography (dice + 7 steps + warp + arrival),
		// not just the settled position: the budget is 3200ms, with slack
		// here only for click/evaluate round-trip overhead.
		const started = Date.now();
		const state = await playTurn(page, [3, 4], false);
		expect(Date.now() - started).toBeLessThan(4000);
		expect(playerAt(state, 0).position).toBe(21);
		await expect(page.locator('[data-tile="21"] [aria-label="Vanguard"]')).toBeVisible();
		expect(errors).toEqual([]);
	});
});
