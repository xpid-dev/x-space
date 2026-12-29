import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startGame(page: Page, dice: string) {
	// deck=no-shuffle keeps card draws in definition order (benign first
	// cards) so scripted positions/credits stay deterministic.
	await page.goto(`/?dice=${dice}&deck=no-shuffle`);
	await expect(page.getByTestId("start-match")).toBeVisible();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/** End the turn without rolling (allowed pre-roll; no movement, no Earth grant). */
async function skipTurn(page: Page) {
	await page.getByTestId("end-turn").click();
}

/** Roll, resolve whichever pending dialog opens (preferring `action`), then end turn. */
async function turn(page: Page, action: "pass" | "buy" | "build" | "skip" | "none" = "pass") {
	await page.getByTestId("roll-dice").click();
	const preferred =
		action === "buy"
			? "buy-property"
			: action === "build"
				? "build-upgrade"
				: action === "skip"
					? "skip-upgrade"
					: "pass-property";
	// Card landings now open a dialog that blocks End Turn, so every turn
	// (including "none") resolves whatever dialog appears. Dismissing a card
	// can chain into a buy/upgrade dialog, so repeat only after a click.
	const ids =
		action === "none"
			? [
					"auction-drop",
					"dismiss-card",
					"takeover-pass",
					"pass-property",
					"skip-upgrade",
					"buy-property",
					"build-upgrade",
				]
			: [
					"auction-drop",
					preferred,
					"dismiss-card",
					"pass-property",
					"skip-upgrade",
					"buy-property",
					"build-upgrade",
					"takeover-pass",
				];
	for (let attempt = 0; attempt < 3; attempt += 1) {
		// Dialogs render synchronously after the roll, so poll tightly first.
		// If none appears, End Turn must be enabled (no pending action);
		// if it is still disabled, a dialog is just rendering late — wait
		// longer for it instead of clicking a disabled button.
		let dialogOpen = false;
		try {
			await expect
				.poll(
					async () => {
						dialogOpen = (await page.locator('[role="dialog"]').count()) > 0;
						return dialogOpen;
					},
					{ timeout: 100, intervals: [10] },
				)
				.toBe(true);
		} catch {
			// No dialog yet — confirm via End Turn before giving up.
		}
		if (
			!dialogOpen &&
			(await page
				.getByTestId("end-turn")
				.isEnabled()
				.catch(() => false))
		) {
			break;
		}
		if (!dialogOpen) {
			try {
				await expect
					.poll(async () => (await page.locator('[role="dialog"]').count()) > 0, {
						timeout: 2_000,
						intervals: [25],
					})
					.toBe(true);
				dialogOpen = true;
			} catch {
				break;
			}
		}
		let clicked = false;
		for (const id of ids) {
			if (
				await page
					.getByTestId(id)
					.isVisible()
					.catch(() => false)
			) {
				await page.getByTestId(id).click({ timeout: 5_000 });
				clicked = true;
				break;
			}
		}
		if (!clicked) break;
		// No manual overlay wait: the End Turn click below auto-waits for
		// actionability, which already excludes the exiting overlay.
	}
	await page.getByTestId("end-turn").click();
}

test("buying marks ownership and the opponent pays rent on landing", async ({ page }) => {
	const errors = watchErrors(page);
	// P0: 1+1 -> Venus (buy). P1: 1+1 -> Venus (rent 2).
	await startGame(page, "1,1,1,1");
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("buy-property").click();
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-tier", "0");
	await expect(page.getByTestId("hud-credits")).toContainText("1440");
	await page.getByTestId("end-turn").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("hud-credits")).toContainText("1498");
	await expect(page.getByTestId("activity-log")).toContainText("paid 2 CR to Player 1");
	expect(errors).toEqual([]);
});

test("passing leaves a tile unowned", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1");
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-property").click();
	// Passing opens an auction; the other pilot drops out, leaving it unowned.
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("auction-dialog")).toHaveCount(0);
	await expect(page.getByTestId("tile-2")).not.toHaveAttribute("data-owner", /./);
	expect(errors).toEqual([]);
});

test("on-landing upgrade builds an outpost and shows it on the tile", async ({ page }) => {
	const errors = watchErrors(page);
	// P0 buys Venus, loops 11+12+2+3 back to Venus and builds. P1 filler 4s.
	const dice = [1, 1, 3, 1, 6, 5, 3, 1, 6, 6, 3, 1, 1, 1, 3, 1, 1, 2].join(",");
	await startGame(page, dice);
	await turn(page, "buy"); // P0 Venus
	await turn(page, "none"); // P1 card
	await turn(page, "pass"); // P0 Europa
	await turn(page, "pass"); // P1 Ceres
	await turn(page, "none"); // P0 card
	await turn(page, "pass"); // P1 Jupiter
	await turn(page, "pass"); // P0 Moon
	await turn(page, "pass"); // P1 Titan
	await page.getByTestId("roll-dice").click(); // P0 back on Venus
	await expect(page.getByTestId("build-upgrade")).toBeVisible();
	await page.getByTestId("build-upgrade").click();
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-tier", "1");
	expect(errors).toEqual([]);
});

test("starbase rent drives liquidation, mortgage, and bankruptcy to victory", async ({ page }) => {
	const errors = watchErrors(page);
	// P0 buys Venus + Mercury (pair) and starbases Venus (rent 540). P1 drains
	// itself buying all four galaxies + Gateway (1620 CR, minus one Earth
	// grant -> 80 CR), then approaches Venus with one more Earth grant: 280 CR.
	const faces: number[] = [
		1,
		1, // P0 Venus buy
		6,
		6, // P1 Jupiter pass
		6,
		5, // P0 Europa pass
		6,
		6, // P1 Triangulum buy (1000)
		6,
		6, // P0 card
		1,
		1, // P1 Gateway buy (780)
		1,
		1, // P0 Moon pass
		1,
		1, // P1 Earth (+200 -> 980)
		1,
		1, // P0 Mercury buy
		1,
		2, // P1 Andromeda buy (780)
	];
	// Loop 1 Mercury -> Venus (P0 only moves; P1 buys Whirlpool, Sombrero,
	// then skips). Later loops Venus -> Venus, P1 skips every turn.
	faces.push(4, 5, 3, 4, 6, 6, 3, 4, 3, 4, 6, 5, 3, 4, 3, 3, 2, 3);
	for (let loop = 0; loop < 3; loop += 1) {
		faces.push(6, 5, 6, 6, 1, 1, 1, 2);
	}
	// Final approach: P1 17 -> 1 (rent 4, +200 Earth) -> 3 -> 5 -> 21 -> 23 -> 25 -> 27 -> 2.
	// P0 +7 fillers interleaved.
	faces.push(
		3,
		4,
		6,
		6,
		3,
		4,
		1,
		1,
		3,
		4,
		1,
		1,
		3,
		4,
		1,
		1,
		3,
		4,
		1,
		1,
		3,
		4,
		1,
		1,
		3,
		4,
		1,
		1,
		3,
		4,
		1,
		2,
	);
	await startGame(page, faces.join(","));

	await turn(page, "buy"); // P0 Venus
	await turn(page, "pass"); // P1 Jupiter
	await turn(page, "pass"); // P0 Europa
	await turn(page, "buy"); // P1 Triangulum
	await turn(page, "none"); // P0 card
	await turn(page, "buy"); // P1 Gateway
	await turn(page, "pass"); // P0 Moon
	await turn(page, "none"); // P1 Earth
	await turn(page, "buy"); // P0 Mercury
	await turn(page, "buy"); // P1 Andromeda
	// P0: Whirlpool, Pluto, Mercury (skip own), Jupiter, Uranus, card, Venus build.
	// P1: Whirlpool (buy), Sombrero (buy), then skips every turn.
	await turn(page, "pass"); // P0 Whirlpool (unowned yet)
	await turn(page, "buy"); // P1 Whirlpool
	await turn(page, "pass"); // P0 Pluto
	await turn(page, "buy"); // P1 Sombrero
	await turn(page, "skip"); // P0 Mercury
	await skipTurn(page);
	await turn(page, "pass"); // P0 Jupiter
	await skipTurn(page);
	await turn(page, "pass"); // P0 Uranus
	await skipTurn(page);
	await turn(page, "none"); // P0 card
	await skipTurn(page);
	await turn(page, "build"); // P0 Venus Outpost 1
	await skipTurn(page);
	for (let loop = 0; loop < 3; loop += 1) {
		// Venus -> Venus: Europa pass, card, Moon pass, build; P1 skips.
		await turn(page, "pass");
		await skipTurn(page);
		await turn(page, "none");
		await skipTurn(page);
		await turn(page, "pass");
		await skipTurn(page);
		await turn(page, "build");
		await skipTurn(page);
	}
	// P0 +7 fillers: Vesta, Titan, Eris, Venus (skip), Vesta, Titan, Eris, Venus (skip).
	// P1: Mercury rent (+200 Earth, 276 CR), Andromeda, Mars, warp, Eris, card, Moon.
	await turn(page, "pass"); // P0 Vesta
	await turn(page, "none"); // P1 Mercury rent
	await turn(page, "pass"); // P0 Titan
	await turn(page, "none"); // P1 own Andromeda
	await turn(page, "pass"); // P0 Eris
	await turn(page, "buy"); // P1 Mars (drain)
	await turn(page, "skip"); // P0 Venus
	await turn(page, "none"); // P1 warp
	await turn(page, "pass"); // P0 Vesta
	await turn(page, "pass"); // P1 Eris
	await turn(page, "pass"); // P0 Titan
	await turn(page, "none"); // P1 card
	await turn(page, "pass"); // P0 Eris
	await turn(page, "pass"); // P1 Moon
	await turn(page, "skip"); // P0 Venus
	await page.getByTestId("roll-dice").click(); // P1 lands on Venus: rent 540 > 276 CR
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await page.getByTestId("mortgage-3").click(); // Andromeda +100, still short
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("victory-dialog")).toContainText("Player 1 wins!");
	await expect(page.getByTestId("token-1")).toHaveCount(0);
	expect(errors).toEqual([]);
});
