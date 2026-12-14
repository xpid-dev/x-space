/**
 * Milestone-3 card-deck coverage for the built static SPA (run against
 * `vite preview`): deck draws surface as dialogs, kept cards and deck
 * cycling, and the Field Manual's reachability from Setup.
 *
 * Deterministic decks/dice come through the `?e2e=1` (+ optional `?seed=`)
 * seam — never monkey-patched randomness (docs/ENGINEERING.md §4).
 */

import { expect, type Page, test } from "@playwright/test";
import type { TestApi } from "$lib/stores/testSeam";

declare global {
	interface Window {
		__SM?: TestApi;
	}
}

/** Tracks console/page errors for the whole test (the acceptance bar is zero). */
function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
	});
	return errors;
}

/** Waits until `token-p<index>` SETTLED at `space`: settled data-space AND no running animations. */
async function settleToken(page: Page, playerIndex: number, space: number): Promise<void> {
	await page.waitForFunction(
		([index, destination]) => {
			const token = document.querySelector<HTMLElement>(`[data-testid="token-p${index}"]`);
			if (!token) return false;
			return token.dataset.space === String(destination) && token.getAnimations().length === 0;
		},
		[playerIndex, space] as [number, number],
	);
}

/** Seam match start: `?e2e=1` (+ seed) with optional Fast-Pace Modifiers. */
async function seedMatch(
	page: Page,
	players: number,
	modifiers: string[] = [],
	seed?: number,
): Promise<void> {
	const query = seed === undefined ? "?e2e=1" : `?e2e=1&seed=${seed}`;
	await page.goto(`/${query}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.evaluate(([count, mods]) => window.__SM?.start(count, mods), [players, modifiers] as [
		number,
		string[],
	]);
	await expect(page.getByTestId("board-screen")).toBeVisible();
}

/** Forced dice for the ACTIVE pilot (never Math.random patching). */
async function forceRoll(page: Page, dice: [number, number]): Promise<void> {
	await page.evaluate(([a, b]) => window.__SM?.roll([a, b]), [dice[0], dice[1]]);
}

/** Dismiss whatever prompt dialog is open (Continue for cards, Pass/Skip for deeds). */
async function dismissPrompt(page: Page): Promise<void> {
	const dialog = page.getByTestId("action-dialog");
	if (!(await dialog.isVisible())) return;
	for (const testid of ["dialog-continue", "dialog-skip", "dialog-pass"]) {
		const button = page.getByTestId(testid);
		if (await button.isVisible()) {
			await button.click();
			return;
		}
	}
	throw new Error("action dialog open without a dismissable button");
}

test("the Field Manual opens from Setup, matches the implemented rules, and gates nothing", async ({
	page,
}) => {
	const errors = collectErrors(page);

	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	// Reachable directly from Setup …
	await page.getByTestId("help-open-setup").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();

	// … and its copy matches what the engine actually enforces.
	const manual = page.getByTestId("help-screen");
	await expect(manual).toContainText("How a match ends");
	await expect(manual).toContainText("Card decks");
	await expect(manual).toContainText("no card repeats until the whole deck has cycled");
	await expect(manual).toContainText("Fast-Pace Modifiers");
	await expect(manual).toContainText("off unless toggled on at Setup");
	await expect(manual).toContainText("Escape Thrusters");

	// Back returns to Setup (no match running), with zero console noise.
	await page.getByTestId("help-back").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("roll-dice")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("a card draw gates the turn: the dialog names the card, and Continue releases End Turn", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, [], 11);

	// Deterministic deck: Gravity Surge sits on top of the Anomaly draw stack.
	await page.evaluate(() => window.__SM?.deck(["anom-gravity-surge"], []));
	await page.evaluate(() => window.__SM?.place(0, 16));
	await settleToken(page, 0, 16);

	// Sombrero → roll 2 → Anomaly (18) → the draw yanks the ship into the Black Hole.
	await forceRoll(page, [1, 1]);
	await settleToken(page, 0, 14);
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "14");

	// The draw presents itself: named dialog … and End Turn is NOT offered yet.
	const dialog = page.getByTestId("action-dialog");
	await expect(dialog).toContainText("Cosmic Anomaly");
	await expect(dialog).toContainText("Gravity Surge");
	await expect(page.getByTestId("end-turn")).toHaveCount(0);

	// Acknowledging the card gates the next orders: Continue → dialog out → End Turn in.
	await page.getByTestId("dialog-continue").click();
	await expect(dialog).toBeHidden();
	await expect(page.getByTestId("end-turn")).toBeVisible();
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("board-screen")).toHaveAttribute("data-active", "p1");
	expect(errors).toEqual([]);
});

test("both decks present themselves by name — and their effects resolve behind the dialog", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, [], 11);

	await page.evaluate(() => window.__SM?.deck(["anom-solar-flare"], ["subs-waystation-grant"]));

	// p0 lands Anomaly (4) and draws Solar Flare: with no deeds the 25 ₡/deed
	// bill costs nothing, but the card still gates the turn behind its dialog.
	await page.evaluate(() => window.__SM?.place(0, 2));
	await settleToken(page, 0, 2);
	await forceRoll(page, [1, 1]);
	const anomalyDialog = page.getByTestId("action-dialog");
	await expect(anomalyDialog).toContainText("Cosmic Anomaly");
	await expect(anomalyDialog).toContainText("Solar Flare");
	await page.getByTestId("dialog-continue").click();
	await expect(page.getByTestId("end-turn")).toBeVisible();
	await page.getByTestId("end-turn").click(); // p0 → p1

	// p1 lands Transmission (11): the Waystation Grant streams through the log
	// with its deck label, and +50 ₡ already sat in the wallet while it read.
	await page.evaluate(() => window.__SM?.place(1, 8));
	await settleToken(page, 1, 8);
	await forceRoll(page, [1, 2]);
	const transmissionDialog = page.getByTestId("action-dialog");
	await expect(transmissionDialog).toContainText("Subspace Transmission");
	await expect(transmissionDialog).toContainText("Waystation Grant");
	await expect(page.getByTestId("hud-credits")).toHaveText("1,550 ₡"); // 1500 + 50 grant
	await page.getByTestId("dialog-continue").click();
	await expect(transmissionDialog).toBeHidden();
	expect(errors).toEqual([]);
});

test("Escape Thrusters rides in hand and buys free passage out of the Event Horizon", async ({
	page,
}) => {
	const errors = collectErrors(page);
	await seedMatch(page, 2, [], 11);

	// p0 scoops the Thrusters card off the top of the Transmission stack …
	await page.evaluate(() =>
		window.__SM?.deck([], ["subs-escape-thrusters-1", "subs-mining-dividend"]),
	);
	await page.evaluate(() => window.__SM?.place(0, 8));
	await settleToken(page, 0, 8);
	await forceRoll(page, [1, 2]); // 8 → 9,10,11 — Transmission space: draw & KEEP
	const dialog = page.getByTestId("action-dialog");
	await expect(dialog).toContainText("Escape Thrusters");
	await page.getByTestId("dialog-continue").click();
	await page.getByTestId("end-turn").click(); // → p1

	// p1 potters Earth → Moon, answers its own Buy prompt, hands back …
	await forceRoll(page, [1, 1]);
	await dismissPrompt(page);
	await page.getByTestId("end-turn").click(); // → p0 (still at 11, card kept)

	// … p0's fresh turn flies on and parks IN THE BLACK HOLE (11 → 12,13,14).
	await forceRoll(page, [1, 2]);
	await settleToken(page, 0, 14);
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "14");
	await page.getByTestId("end-turn").click(); // → p1

	// p1 drifts about (2 → 3,4 — empty Anomaly pile, nothing to answer), hands back.
	await forceRoll(page, [1, 1]);
	await dismissPrompt(page);
	await page.getByTestId("end-turn").click(); // → p0, TRAPPED, card kept

	// Trapped at the head of its next turn: the kept card buys instant freedom, free.
	const thrusters = page.getByTestId("thrusters-escape");
	await expect(thrusters).toBeVisible();
	await expect(thrusters).toContainText("free");
	await expect(page.getByTestId("fuel-escape")).toBeVisible(); // fuel burn stays available too
	await thrusters.click();
	await expect(thrusters).toHaveCount(0); // spent — the card left the hand for good

	// Freed: the same turn may now roll and fly on (14 → 15,16 — two spaces).
	await forceRoll(page, [1, 1]);
	await settleToken(page, 0, 16);
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "16");
	expect(errors).toEqual([]);
});
