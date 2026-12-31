import { expect, type Page, test } from "@playwright/test";
import type { DiceInput, GameState, Player } from "../../src/lib/engine/types";

const errors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
	const collected: string[] = [];
	page.on("pageerror", (error) => collected.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") collected.push(message.text());
	});
	errors.set(page, collected);
});

test.afterEach(({ page }) => {
	expect(errors.get(page) ?? []).toEqual([]);
});

function token(page: Page, playerId = 1) {
	return page.locator(`[data-player-id="${playerId}"]`);
}

function board(page: Page) {
	return page.locator('[data-screen="board"]');
}

async function launch(page: Page, count: 2 | 3 | 4 = 2, reduced = true): Promise<void> {
	await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: "Mission Briefing" })).toBeVisible();
	if (count !== 2) await page.getByRole("button", { name: `${count} Pilots` }).click();
	await page.getByRole("button", { name: "Launch Mission" }).click();
	await expect(board(page)).toBeVisible();
}

async function getState(page: Page): Promise<GameState> {
	return page.evaluate(() => {
		const api = window.__spaceMonopolyE2E;
		if (!api) throw new Error("E2E seam unavailable");
		return api.getState();
	});
}

async function queueDice(page: Page, dice: DiceInput): Promise<void> {
	await page.evaluate((nextDice) => {
		const api = window.__spaceMonopolyE2E;
		if (!api) throw new Error("E2E seam unavailable");
		api.queueDice(nextDice);
	}, dice);
}

async function setPlayer(page: Page, position: number, patch: Partial<Player> = {}): Promise<void> {
	const state = await getState(page);
	const next: GameState = {
		...state,
		currentPlayerIndex: 0,
		phase: "ready",
		pendingRoll: null,
		lastRoll: null,
		receipt: null,
		players: state.players.map((player, index) =>
			index === 0 ? { ...player, position, ...patch } : { ...player },
		),
	};
	await page.evaluate((nextState) => {
		const api = window.__spaceMonopolyE2E;
		if (!api) throw new Error("E2E seam unavailable");
		api.setState(nextState);
	}, next);
	await expect(token(page)).toHaveAttribute("data-position", String(position));
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: /roll dice/i }).click();
}

async function expectSettled(page: Page, position: number, playerId = 1): Promise<void> {
	await expect(board(page)).toHaveAttribute("data-choreography", "idle");
	await expect(token(page, playerId)).toHaveAttribute("data-position", String(position));
}

test("opens on Setup and launches the selected fleet without bypassing setup", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "Mission Briefing" })).toBeVisible();
	await page.getByRole("button", { name: "3 Pilots" }).click();
	await page.getByRole("button", { name: "Launch Mission" }).click();
	await expect(board(page)).toBeVisible();
	await expect(page.locator("[data-player-id]")).toHaveCount(3);
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2),
	).toBe(true);
});

test("moves normally and wraps around Earth with one Mission Grant", async ({ page }) => {
	await launch(page);
	await queueDice(page, [1, 2]);
	await roll(page);
	await expectSettled(page, 3);
	await setPlayer(page, 26);
	await queueDice(page, [2, 2]);
	await roll(page);
	await expectSettled(page, 2);
	expect((await getState(page)).players[0]?.credits).toBe(1_700);
});

test("resolves both wormholes in the browser", async ({ page }) => {
	await launch(page);
	await setPlayer(page, 5);
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectSettled(page, 21);
	expect((await getState(page)).players[0]?.credits).toBe(1_500);
	await setPlayer(page, 19);
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectSettled(page, 7);
	expect((await getState(page)).players[0]?.credits).toBe(1_700);
});

test("traps, frees on doubles, and releases with paid fuel", async ({ page }) => {
	await launch(page);
	await setPlayer(page, 12);
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectSettled(page, 14);
	expect((await getState(page)).players[0]).toMatchObject({ inBlackHole: true, blackHoleTurns: 0 });

	await setPlayer(page, 14, { inBlackHole: true, blackHoleTurns: 1 });
	await queueDice(page, [3, 3]);
	await roll(page);
	await expectSettled(page, 20);
	expect((await getState(page)).players[0]?.inBlackHole).toBe(false);

	await setPlayer(page, 14, { inBlackHole: true, blackHoleTurns: 0 });
	await queueDice(page, [2, 3]);
	await roll(page);
	await expect(board(page)).toHaveAttribute("data-phase", "awaiting-escape");
	await page.getByRole("button", { name: "Pay 50 CR" }).click();
	await expectSettled(page, 19);
	expect((await getState(page)).players[0]?.credits).toBe(1_450);
});

test("maximum-roll warp stays choreographed and settles at the paired gate", async ({ page }) => {
	await launch(page, 2, false);
	await setPlayer(page, 23);
	await queueDice(page, [6, 6]);
	await roll(page);
	await expectSettled(page, 21);
});

test("four ships occupy a non-overlapping 2x2 dock and mobile has no overflow", async ({
	page,
}) => {
	await launch(page, 4);
	const dockTokens = page.locator('[data-space-index="0"] [data-player-id]');
	await expect(dockTokens).toHaveCount(4);
	const boxes = await dockTokens.evaluateAll((elements) =>
		elements.map((element) => {
			const rect = element.getBoundingClientRect();
			return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
		}),
	);
	for (let first = 0; first < boxes.length; first += 1) {
		for (let second = first + 1; second < boxes.length; second += 1) {
			const a = boxes[first];
			const b = boxes[second];
			if (!a || !b) throw new Error("Missing dock token bounds");
			const overlaps =
				a.left < b.right - 0.5 &&
				a.right > b.left + 0.5 &&
				a.top < b.bottom - 0.5 &&
				a.bottom > b.top + 0.5;
			expect(overlaps).toBe(false);
		}
	}
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2),
	).toBe(true);
	await expect(page.locator(".token-dock").first()).toBeVisible();
});

test("reduced motion settles dice and position without a motion queue", async ({ page }) => {
	await launch(page);
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectSettled(page, 2);
	await expect(page.locator(".dice-tray")).toHaveAttribute("data-dice-total", "2");
	await expect(board(page)).toHaveAttribute("data-choreography", "idle");
});
