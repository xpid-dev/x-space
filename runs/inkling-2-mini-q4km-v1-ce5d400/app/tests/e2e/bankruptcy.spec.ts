import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 2 — liquidation → bankruptcy → victory modal.
 *
 * The deterministic roll sequence was derived from a real engine-simulated
 * 15-turn 2-player game (verified against the engine): P1 buys expensive
 * spaces, Player 2 stacks up a galaxy empire, and Player 1 lands on P2's
 * Triangulum (4 Galaxies → 400 CR rent) with insufficient credits and is
 * eliminated. The last remaining player (P2) triggers the victory modal.
 *
 * The rolls were chosen to land only on non-card spaces (no card dialogs).
 */

const SETUP_SHUFFLE_VALUES = Array(30).fill(0.5);

const dieValue = (die: number) => (die - 1) / 6 + 0.01;

const forceDice = (page: Page, pairs: [number, number][]) =>
	page.addInitScript(
		(values) => {
			let i = 0;
			window.Math.random = () => values[i++ % values.length];
		},
		[...SETUP_SHUFFLE_VALUES, ...pairs.flatMap(([d1, d2]) => [dieValue(d1), dieValue(d2)])],
	);

type TurnAction = "buy" | "pass" | "bankrupt" | null;

const TURNS: { dice: [number, number]; action: TurnAction }[] = [
	{ dice: [1, 1], action: "buy" }, // P1 → 2 (Venus, 120)
	{ dice: [1, 2], action: "buy" }, // P2 → 3 (Andromeda, 200)
	{ dice: [1, 2], action: "buy" }, // P1 → 5 (Mars, 130)
	{ dice: [2, 5], action: "buy" }, // P2 → 10 (Whirlpool, 190)
	{ dice: [1, 2], action: "buy" }, // P1 → 8 (Ceres, 170)
	{ dice: [2, 5], action: "buy" }, // P2 → 17 (Sombrero, 225)
	{ dice: [1, 1], action: null }, // P1 → 10 (Whirlpool) — auto rent (3 Galaxies → 152 CR)
	{ dice: [2, 5], action: "buy" }, // P2 → 24 (Triangulum, 250)
	{ dice: [1, 2], action: "pass" }, // P1 → 13 (Europa) — unowned → pass
	{ dice: [1, 1], action: "pass" }, // P2 → 26 (Orbital Gateway) — unowned → pass
	{ dice: [1, 2], action: "buy" }, // P1 → 16 (Titan, 310)
	{ dice: [1, 1], action: null }, // P2 → 0 (Earth, +200 Mission Grant)
	{ dice: [2, 1], action: "pass" }, // P1 → 19 (Uranus) — unowned → pass
	{ dice: [1, 1], action: null }, // P2 → 2 (Venus) — auto rent 6
	{ dice: [2, 3], action: "bankrupt" }, // P1 → 24 (Triangulum) — 4 Galaxies → 400 CR rent → liquidate → bankrupt
];

async function resolveTurn(page: Page, action: TurnAction) {
	if (action === "bankrupt") {
		// Liquidation dialog: go bankrupt directly.
		const bankrupt = page.getByTestId("bankrupt-button");
		await expect(bankrupt).toBeVisible({ timeout: 5_000 });
		await bankrupt.click();
		return;
	}

	const dialog = page
		.getByTestId("buy-property-button")
		.or(page.getByTestId("pass-property-button"))
		.or(page.getByTestId("bankrupt-button"))
		.or(page.getByTestId("victory-dialog"));

	await dialog
		.first()
		.waitFor({ state: "visible", timeout: 1_200 })
		.catch(() => {});

	if (action === "buy") {
		const buy = page.getByTestId("buy-property-button");
		await expect(buy).toBeVisible();
		await buy.click();
		return;
	}
	if (action === "pass") {
		const pass = page.getByTestId("pass-property-button");
		await expect(pass).toBeVisible();
		await pass.click();
		return;
	}
	// action === null: no dialog should appear.
	if (
		await page
			.getByTestId("buy-property-button")
			.isVisible()
			.catch(() => false)
	) {
		throw new Error("Unexpected buy prompt on an expected-inert turn");
	}
	if (
		await page
			.getByTestId("pass-property-button")
			.isVisible()
			.catch(() => false)
	) {
		throw new Error("Unexpected dialog on an expected-inert turn");
	}
	if (
		await page
			.getByTestId("bankrupt-button")
			.isVisible()
			.catch(() => false)
	) {
		throw new Error("Unexpected liquidation dialog on an expected-inert turn");
	}
}

test.describe("Milestone 2 bankruptcy & victory flow", () => {
	test.describe.configure({ mode: "serial" });

	test("P1 exhausts credits, is eliminated, and P2 triggers the victory modal", async ({
		page,
	}) => {
		const errors: string[] = [];
		page.on("pageerror", (err) => errors.push(err.message));
		page.on("console", (msg) => {
			if (msg.type() === "error") errors.push(msg.text());
		});

		await forceDice(
			page,
			TURNS.map((turn) => turn.dice),
		);
		await page.goto("/");

		for (let i = 0; i < TURNS.length; i++) {
			const turn = TURNS[i];
			await page.getByTestId("roll-dice-button").click();
			await resolveTurn(page, turn.action);
			if (i < TURNS.length - 1) {
				await page.getByTestId("end-turn-button").click();
			}
		}

		// Victory modal with the correct winner.
		const victory = page.getByTestId("victory-dialog");
		await expect(victory).toBeVisible({ timeout: 5_000 });
		await expect(victory).toContainText("Player 2");

		// Player 1 is eliminated and greyed out; Player 2 is active.
		const strip = page.getByTestId("player-strip");
		await expect(strip.locator('[data-player="1"]')).toHaveAttribute("data-eliminated", "true");
		await expect(strip.locator('[data-player="1"]')).toContainText("Eliminated");
		await expect(strip.locator('[data-player="2"]')).toHaveAttribute("data-eliminated", "false");

		// Activity log shows the elimination and the victory.
		const log = page.getByTestId("activity-log");
		await expect(log).toContainText("gone bankrupt");
		await expect(log).toContainText("last ship standing");

		expect(errors).toEqual([]);
	});
});
