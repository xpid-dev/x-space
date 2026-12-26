import { expect, type Page } from "@playwright/test";
import { createGame, endTurn, rollDiceAndMove } from "../../src/lib/engine/game";
import { createRng, SUB_TAG_CARDS, subRng } from "../../src/lib/engine/rng";
import type { GameState, PlayerCount } from "../../src/lib/engine/types";

export type Script = Array<"roll" | "endTurn">;

export interface RolledState {
	final: GameState;
}

/**
 * Replay the pure engine with the same seed the app installs — expected values
 * come from the single source of truth, never from DOM dice or element reads.
 */
export function replay(
	seed: number,
	count: PlayerCount,
	script: Script,
	credits?: number[],
): RolledState {
	let state = createGame(count, credits ? { credits } : undefined);
	const rng = createRng(seed);
	// Mirror the app store's sub-streams: card draws never consume dice.
	const cardRng = subRng(seed, SUB_TAG_CARDS);
	for (const step of script) {
		if (step === "roll") state = rollDiceAndMove(state, rng, cardRng);
		else state = endTurn(state);
	}
	return { final: state };
}

/** Start a game via the setup screen, waiting for the board to settle. */
export async function startGame(page: Page, seed: number, count: PlayerCount, credits?: number[]) {
	const query = credits ? `seed=${seed}&credits=${credits.join(",")}` : `seed=${seed}`;
	await page.goto(`/?${query}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`count-option-${count}`).click();
	await page.getByTestId("start-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await expect(page.getByTestId("seed-badge")).toHaveText(`seed ${seed}`);
}

/**
 * Dismiss any on-landing dialog the freshly rolled move triggered, so the
 * script can keep driving the board. Buy / Upgrade / Card dialogs are
 * auto-dismissed (Pass / Skip / Continue) — Liquidation and Takeover are
 * left visible so a scenario that needs them stays observable.
 *
 * Uses the seam: waits for the dialog a landing opens (or confirms none
 * appears within the window) via a bounded, auto-retrying selector wait —
 * never wall-clock timers.
 */
export async function dismissOnLandingDialogs(page: Page) {
	const dialog = await page
		.waitForSelector(
			'[data-testid="buy-dialog"][data-state="open"], [data-testid="upgrade-dialog"][data-state="open"], [data-testid="card-dialog"][data-state="open"]',
			{ state: "visible", timeout: 2_000 },
		)
		.catch(() => null);
	if (!dialog) return; // no dialog — nothing to dismiss

	const testId = await dialog.getAttribute("data-testid");
	if (testId === "buy-dialog") {
		await page.getByTestId("buy-pass-button").click();
		await expect(page.getByTestId("buy-dialog")).not.toBeVisible();
	} else if (testId === "upgrade-dialog") {
		await page.getByTestId("upgrade-skip-button").click();
		await expect(page.getByTestId("upgrade-dialog")).not.toBeVisible();
	} else if (testId === "card-dialog") {
		await page.getByTestId("card-continue-button").click();
		await expect(page.getByTestId("card-dialog")).not.toBeVisible();
	}
}

/**
 * Run a scripted sequence of rolls / end-turns against a page that is already
 * at the board. Dialogs opened by on-landing resolve are dismissed with
 * their cheapest action — the richer assertions live in economy.spec.ts.
 */
export async function runScript(page: Page, script: Script) {
	for (const step of script) {
		if (step === "roll") {
			await page.getByTestId("roll-button").click();
			await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true", {
				timeout: 10_000,
			});
			await dismissOnLandingDialogs(page);
		} else {
			await page.getByTestId("end-turn-button").click();
		}
	}
}

export function collectErrors(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
	const consoleErrors: string[] = [];
	const pageErrors: string[] = [];
	page.on("pageerror", (err) => pageErrors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") consoleErrors.push(msg.text());
	});
	return { consoleErrors, pageErrors };
}
