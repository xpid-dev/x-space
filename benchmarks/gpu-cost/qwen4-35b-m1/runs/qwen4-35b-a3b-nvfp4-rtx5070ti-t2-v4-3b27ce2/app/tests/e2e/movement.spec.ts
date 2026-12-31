import { expect, type Page, test } from "@playwright/test";
import { createGame, createSeededRng } from "../../src/lib/engine/game";
import type { GameState } from "../../src/lib/engine/types";
import { ALL_EVENT_KEYS, type EventKey, findMissionSeed, mirrorRoll } from "./mission-helpers";

/**
 * Reduced motion collapses every choreography beat to 0ms, so the settled
 * engine state is observable immediately — no blind sleeps anywhere.
 * A headless engine mirror seeded with the same `?testSeed=` drives the
 * expected positions/credits; the browser must agree after every roll.
 */
test.use({ reducedMotion: "reduce" });

const mission = findMissionSeed();

async function expectSettled(page: Page, state: GameState): Promise<void> {
	for (const player of state.players) {
		await expect(page.locator(`[data-player="${player.id}"]`)).toHaveAttribute(
			"data-tile",
			String(player.position),
		);
		await expect(page.locator(`[data-player-stand="${player.id}"] [data-credits]`)).toHaveAttribute(
			"data-credits",
			String(player.credits),
		);
	}
}

test(`mission seed ${String(mission.seed)} flies wrap, wormholes, and the Black Hole`, async ({
	page,
}) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});

	await page.goto(`/?testSeed=${String(mission.seed)}`);
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	const board = page.locator("[data-board]");
	await expect(board).toBeVisible();

	let state = createGame(2);
	const rng = createSeededRng(mission.seed);
	const observed = new Set<EventKey>();
	let rolls = 0;

	for (let turn = 0; turn < 80 && observed.size < ALL_EVENT_KEYS.length; turn += 1) {
		await page.getByRole("button", { name: /ROLL DICE/i }).click();
		rolls += 1;
		await expect(board).toHaveAttribute("data-resolved-rolls", String(rolls));
		await expect(board).toHaveAttribute("data-busy", "false");

		const result = mirrorRoll(state, rng);
		state = result.state;
		await expectSettled(page, state);

		if (state.lastRoll) {
			const [d1, d2] = state.lastRoll.dice;
			await expect(page.locator("[data-dice]")).toHaveAttribute(
				"data-dice",
				`${String(d1)},${String(d2)}`,
			);
		}

		const log = page.locator("[data-dispatch-log]");
		for (const key of result.events) {
			observed.add(key);
			if (key === "capture") {
				const trapped = state.players.find((p) => p.inBlackHole);
				expect(trapped).toBeDefined();
				await expect(page.locator(`[data-player="${trapped?.id}"]`)).toHaveAttribute(
					"data-trapped",
					"true",
				);
				await expect(page.locator("[data-eh-lock]")).toBeVisible();
			} else if (key === "escape") {
				await expect(page.locator('[data-player][data-trapped="false"]').first()).toBeVisible();
				await expect(log).toContainText(/fuel|horizon/i);
			} else if (key === "warpAlpha" || key === "warpBeta") {
				await expect(log).toContainText(/Wormhole (Alpha|Beta)/i);
			} else if (key === "earthPass") {
				await expect(log).toContainText(/Earth flyby/i);
			}
		}

		await page.getByRole("button", { name: /END TURN/i }).click();
	}

	expect(observed.size).toBe(ALL_EVENT_KEYS.length);
	expect(rolls).toBeGreaterThanOrEqual(4);
	expect(errors).toEqual([]);
});
