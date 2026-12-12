import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 3 — Space Twists, Cards & Speed Modes.
 *
 * Covers the New Game Setup screen (players, ship colors/icons, speed
 * modifiers), the card draw dialog, the keepable Escape Thrusters flow, and
 * the turn-handoff banner.
 *
 * The deterministic flows use a seeded Math.random: 30 neutral values feed the
 * two deck shuffles at match creation, then real dice draws are laid out in
 * turn order.
 */

const dieValue = (die: number) => (die - 1) / 6 + 0.01;

function forceMathRandom(page: Page, rngValues: number[]) {
	page.addInitScript((values) => {
		let i = 0;
		window.Math.random = () => values[i++ % values.length];
	}, rngValues);
}

function neutralNeutralPrefix(): number[] {
	return Array(30).fill(0.5);
}

const collectErrors = (page: Page) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
};

test.describe("Milestone 3 — setup screen, cards & speed modifiers", () => {
	test("Game setup screen: configure players, toggles and start a match", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");

		// Open the setup screen from the header.
		await page.getByTestId("reset-game-button").click();
		await expect(page.getByTestId("game-setup")).toBeVisible();

		// Pick 3 players.
		await page.getByTestId("setup-count-3").click();
		await expect(page.getByTestId("setup-player-3")).toBeVisible();

		// Rename Player 1 and 2.
		await page.getByTestId("setup-name-1").fill("Alpha");
		await page.getByTestId("setup-name-2").fill("Bravo");

		// Change Player 1's color and icon.
		await page.getByTestId("setup-color-1-fb7185").click();
		await page.getByTestId("setup-icon-1-satellite").click();

		// Toggle the Quick Start modifier on.
		await page.locator("[data-testid='setup-toggle-quick-start'] [role='switch']").click();

		await page.getByTestId("setup-start-button").click();

		// Setup closes and the match starts with 3 players and Quick Start.
		await expect(page.getByTestId("game-setup")).toHaveCount(0);
		const strip = page.getByTestId("player-strip");
		await expect(strip.locator("[data-player]")).toHaveCount(3);
		// Custom names surface.
		await expect(strip).toContainText("Alpha");
		await expect(strip).toContainText("Bravo");
		// Quick Start dealt 2 unique properties per player.
		for (const id of [1, 2, 3]) {
			await expect(strip.locator(`[data-player='${id}']`)).toContainText("2 spaces");
		}
		expect(errors).toEqual([]);
	});

	test("Quick Start is off by default (fresh match has zero spaces)", async ({ page }) => {
		await page.goto("/");
		await page.getByTestId("reset-game-button").click();
		// Quick Start toggle should be off at creation.
		await expect(
			page.locator("[data-testid='setup-toggle-quick-start'] [role='switch']"),
		).toHaveAttribute("data-state", "unchecked");
		await page.getByTestId("setup-cancel-button").click();
		// Cancelling returns to the current game untouched.
		const strip = page.getByTestId("player-strip");
		await expect(strip.locator("[data-player]")).toHaveCount(2);
		for (const id of [1, 2]) {
			await expect(strip.locator(`[data-player='${id}']`)).toContainText("0 spaces");
		}
	});

	test("Turn banner announces the active ship on game start", async ({ page }) => {
		await page.goto("/");
		const banner = page.getByTestId("turn-banner");
		await expect(banner).toContainText("Player 1");
		await expect(banner).toContainText("Round 1");
	});

	test("Card space: Cosmic Anomaly draws a card and resolves it", async ({ page }) => {
		const errors = collectErrors(page);
		const pairs: [number, number][] = [[1, 3]]; // 0 → 4 (Cosmic Anomaly)
		forceMathRandom(page, [
			...neutralNeutralPrefix(),
			...pairs.flatMap(([d1, d2]) => [dieValue(d1), dieValue(d2)]),
		]);

		await page.goto("/");
		await page.getByTestId("roll-dice-button").click();

		// The draw dialog opens (deterministic first card in the shuffled deck).
		await expect(page.getByTestId("card-dialog")).toBeVisible();
		await expect(page.getByTestId("card-name")).toContainText("Gravitational Lens");

		// Effect was applied: the player drifted 2 spaces back (4 → 2).
		await page.getByTestId("card-continue-button").click();
		await expect(page.getByTestId("card-dialog")).toHaveCount(0);
		await expect(page.getByTestId("player-strip")).toContainText("Space 2");

		// Non-keepable cards show no Keep button.
		await expect(page.getByTestId("card-keep-button")).toHaveCount(0);

		// Turn still ends normally.
		await page.getByTestId("end-turn-button").click();
		await expect(page.getByTestId("player-strip")).toContainText("Player 2");

		expect(errors).toEqual([]);
	});

	test("Escape Thrusters: keepable card stays in hand", async ({ page }) => {
		const errors = collectErrors(page);
		// Deterministic prefix: cosmic deck is shuffled with 0.5 values, the
		// subspace deck is re-shuffled so Escape Thrusters lands on top.
		const rngValues = [
			...Array(15).fill(0.5),
			0.09379732613162944,
			0.27829661978329373,
			0.41983222980975743,
			0.7216796878360583,
			0.1630916596218439,
			0.6412544551497579,
			0.8524144891893559,
			0.44132220765637337,
			0.8790897135059768,
			0.12480056291669633,
			0.6990312639153708,
			0.10302853589087191,
			0.9726698701142659,
			0.5234476330333612,
			0.742504239428092,
		];
		// P1 walks to the Subspace Transmission at Space 25 via ordinary spaces.
		const pairs: [number, number][] = [
			[1, 2], // P1: 0 → 3 (Andromeda) — pass
			[1, 1], // P2: 0 → 2 (Venus) — pass
			[2, 4], // P1: 3 → 9 (Vesta) — pass
			[1, 2], // P2: 2 → 5 (Mars) — pass
			[2, 5], // P1: 9 → 16 (Titan) — pass
			[1, 2], // P2: 5 → 8 (Ceres) — pass
			[1, 2], // P1: 16 → 19 (Uranus) — pass
			[1, 1], // P2: 8 → 10 (Whirlpool) — pass
			[2, 4], // P1: 19 → 25 (Subspace Transmission)
		];
		forceMathRandom(page, [
			...rngValues,
			...pairs.flatMap(([d1, d2]) => [dieValue(d1), dieValue(d2)]),
		]);

		await page.goto("/");

		const passTurn = async () => {
			await page.getByTestId("roll-dice-button").click();
			const dialog = page
				.getByTestId("pass-property-button")
				.or(page.getByTestId("skip-upgrade-button"));
			const visible = await dialog
				.first()
				.waitFor({ state: "visible", timeout: 600 })
				.then(() => true)
				.catch(() => false);
			if (visible) {
				if (
					await page
						.getByTestId("pass-property-button")
						.isVisible()
						.catch(() => false)
				) {
					await page.getByTestId("pass-property-button").click();
				} else {
					await page.getByTestId("skip-upgrade-button").click();
				}
			}
			await page.getByTestId("end-turn-button").click();
		};

		// First 8 turns walk the players to the Subspace Transmission.
		for (let i = 0; i < 8; i++) {
			await passTurn();
		}

		// Ninth turn (Player 1): 19 → 25 (Subspace Transmission).
		await page.getByTestId("roll-dice-button").click();
		await expect(page.getByTestId("card-dialog")).toBeVisible();
		await expect(page.getByTestId("card-name")).toContainText("Escape Thrusters");

		// Keepable: both Discard and Keep buttons appear.
		await expect(page.getByTestId("card-keep-button")).toBeVisible();
		await page.getByTestId("card-keep-button").click();
		await expect(page.getByTestId("card-dialog")).toHaveCount(0);

		// The card is in hand — the thruster chip shows up in the HUD.
		await expect(page.getByTestId("escape-thrusters-chip")).toContainText(
			"Escape Thrusters ×1 in hand",
		);

		expect(errors).toEqual([]);
	});
});
