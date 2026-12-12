import { expect, type Page, test } from "@playwright/test";

/**
 * The game boots from a freshly-created match, which shuffles two card decks
 * (30 neutral RNG values) before any dice are rolled. Prepend 30 neutral values
 * so the first dice draws land at the documented positions.
 */
const SETUP_SHUFFLE_VALUES = Array(30).fill(0.5);

const dieValue = (die: number) => (die - 1) / 6 + 0.01;

test.describe("movement, wrap-around, wormholes, Black Hole", () => {
	test.describe.configure({ mode: "serial" });

	const collectErrors = (page: Page) => {
		const errors: string[] = [];
		page.on("pageerror", (err) => errors.push(err.message));
		page.on("console", (msg) => {
			if (msg.type() === "error") errors.push(msg.text());
		});
		return errors;
	};

	/** Force the next `Math.random()` calls to return the given die values. */
	const forceDice = (page: Page, pairs: [number, number][]) =>
		page.addInitScript(
			(values) => {
				let i = 0;
				window.Math.random = () => values[i++ % values.length];
			},
			[...SETUP_SHUFFLE_VALUES, ...pairs.flatMap(([d1, d2]) => [dieValue(d1), dieValue(d2)])],
		);

	/**
	 * Resolve any modal the active player lands on (buy/upgrade prompts) by
	 * passing. Liquidation/Victory modals should never appear here.
	 */
	const resolveDialogs = async (page: Page) => {
		const union = page
			.getByTestId("pass-property-button")
			.or(page.getByTestId("skip-upgrade-button"))
			.or(page.getByTestId("bankrupt-button"))
			.or(page.getByTestId("victory-dialog"));

		// Wait for the modal (or confirm none appears) before resolving.
		await union
			.first()
			.waitFor({ state: "visible", timeout: 1200 })
			.catch(() => {});

		if (
			await page
				.getByTestId("bankrupt-button")
				.isVisible()
				.catch(() => false)
		) {
			throw new Error("Unexpected liquidation dialog in movement tests");
		}
		if (
			await page
				.getByTestId("victory-dialog")
				.isVisible()
				.catch(() => false)
		) {
			throw new Error("Unexpected victory dialog in movement tests");
		}
		if (
			await page
				.getByTestId("pass-property-button")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("pass-property-button").click();
			return;
		}
		if (
			await page
				.getByTestId("skip-upgrade-button")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("skip-upgrade-button").click();
			return;
		}
	};

	const rollDice = async (page: Page) => {
		await page.getByTestId("roll-dice-button").click();
		await resolveDialogs(page);
		await expect(page.getByTestId("player-strip")).toContainText("Space");
	};

	test("ships roll, move and wrap around Earth with the Mission Grant", async ({ page }) => {
		const errors = collectErrors(page);
		// Three rolls: (6,6) → 12, (6,6) → 24, (6,1) = 7 → 24 + 7 = 31 → 3 (wraps past Earth)
		await forceDice(page, [
			[6, 6],
			[6, 6],
			[6, 1],
		]);

		await page.goto("/");
		const strip = page.getByTestId("player-strip");
		await expect(strip).toContainText("Space 0");

		await rollDice(page); // 0 → 12
		await expect(strip).toContainText("Space 12");
		await rollDice(page); // 12 → 24
		await expect(strip).toContainText("Space 24");
		await rollDice(page); // 24 → 3 (Earth grant +200)
		await expect(strip).toContainText("Space 3");
		await expect(strip).toContainText("1200 CR");

		// Token visible on the landing tile (Space 3)
		await expect(page.locator("[data-space='3'] span[title='Player 1']")).toBeVisible();
		// Earth tile is now empty (playersLeft)
		await expect(page.locator("[data-space='0'] span[title='Player 1']")).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("Wormhole Alpha warps a ship to Wormhole Beta", async ({ page }) => {
		const errors = collectErrors(page);
		// Roll (6,1) = 7 → land on Wormhole Alpha (7) → warp to 21
		await forceDice(page, [[6, 1]]);

		await page.goto("/");
		await rollDice(page);
		await expect(page.getByTestId("player-strip")).toContainText("Space 21");

		await expect(page.locator("[data-space='21'] span[title='Player 1']")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Wormhole Beta warps to Wormhole Alpha and collects Earth payout", async ({ page }) => {
		const errors = collectErrors(page);
		// Rolls: (1,1)=2 → 2, (2,5)=7 → 9, (6,6)=12 → 21 (Wormhole Beta) → warp to 7
		await forceDice(page, [
			[1, 1],
			[2, 5],
			[6, 6],
		]);

		await page.goto("/");
		await rollDice(page);
		await expect(page.getByTestId("player-strip")).toContainText("Space 2");
		await rollDice(page);
		await expect(page.getByTestId("player-strip")).toContainText("Space 9");
		await rollDice(page); // land on 21 → warp to 7
		const strip = page.getByTestId("player-strip");
		await expect(strip).toContainText("Space 7");
		await expect(strip).toContainText("1200 CR"); // +200 Mission Grant

		await expect(page.locator("[data-space='7'] span[title='Player 1']")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("Black Hole trap: trapped player pays fuel to escape", async ({ page }) => {
		const errors = collectErrors(page);
		// Rolls: (6,6)=12 → 12, (1,1)=2 → 14 (Black Hole)
		await forceDice(page, [
			[6, 6],
			[1, 1],
		]);

		await page.goto("/");
		await rollDice(page);
		await expect(page.getByTestId("player-strip")).toContainText("Space 12");
		await rollDice(page); // 12 + 2 = 14 → trapped

		const strip = page.getByTestId("player-strip");
		await expect(strip).toContainText("Space 14");
		await expect(page.getByTestId("pay-fuel-button")).toBeVisible();

		await page.getByTestId("pay-fuel-button").click();
		// Freed in place, credits reduced by FUEL_COST (100)
		await expect(strip).toContainText("Space 14");
		await expect(strip).toContainText("900 CR");
		await expect(page.getByTestId("pay-fuel-button")).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test("Black Hole doubles escape frees and moves the ship", async ({ page }) => {
		const errors = collectErrors(page);
		// Rolls: (6,6)=12 → 12, (1,1)=2 → 14 (trap), (5,5)=10 (doubles) → escape + move
		await forceDice(page, [
			[6, 6],
			[1, 1],
			[5, 5],
		]);

		await page.goto("/");
		await rollDice(page); // 12
		await rollDice(page); // 14 → trapped
		await expect(page.getByTestId("pay-fuel-button")).toBeVisible();
		await rollDice(page); // doubles → escape → 14 + 10 = 24

		const strip = page.getByTestId("player-strip");
		await expect(strip).toContainText("Space 24");
		await expect(page.getByTestId("pay-fuel-button")).toHaveCount(0);
		await expect(page.locator("[data-space='24'] span[title='Player 1']")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("2–4 ships selectable from the hotseat header", async ({ page }) => {
		const errors = collectErrors(page);

		await page.goto("/");
		const strip = page.getByTestId("player-strip");
		await expect(strip).toContainText("Player 2");

		await page.getByTestId("player-count-4").click();
		// Fresh 4-player game: strip shows all four, tokens on Earth tile
		await expect(strip.locator("[data-player]")).toHaveCount(4);
		await expect(page.locator("[data-space='0'] span[title='Player 1']")).toBeVisible();

		await page.getByTestId("player-count-2").click();
		await expect(strip.locator("[data-player]")).toHaveCount(2);
		expect(errors).toEqual([]);
	});
});
