import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, query: string, count = 2) {
	await page.goto(`/?${query}`);
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: String(count), exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
}

function ship(page: Page, id: number) {
	return page.locator(`span[data-player="${id}"]`);
}

function tile(page: Page, name: string) {
	return page.locator(`[data-space-name="${name}"]`);
}

/** Only dialogs in the open state — closed ones stay mounted for exit animation. */
function openDialog(page: Page) {
	return page.locator('[role="dialog"][data-state="open"]');
}

async function expectShipAt(page: Page, id: number, space: number) {
	await expect(ship(page, id)).toHaveAttribute("data-space", String(space), { timeout: 5000 });
}

async function roll(page: Page) {
	await page.getByRole("button", { name: /Roll Dice/i }).click();
}

async function endTurn(page: Page) {
	await page.getByRole("button", { name: /End Turn/i }).click();
}

/** Dismiss a drawn CardDialog ("Got it") if a card landing opened one. */
async function dismissCardIfDrawn(page: Page) {
	await page.waitForFunction(
		() => {
			const open = document.querySelector('[role="dialog"][data-state="open"]');
			const gotIt = open
				? [...open.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Got it")
				: undefined;
			const end = [...document.querySelectorAll("button")].find((b) =>
				b.textContent?.includes("End Turn"),
			);
			return !!gotIt || (end !== undefined && !end.hasAttribute("disabled"));
		},
		null,
		{ timeout: 5000 },
	);
	const gotIt = openDialog(page).getByRole("button", { name: /^Got it$/ });
	if (await gotIt.isVisible()) await gotIt.click();
}

/** Dismiss a Buy (Pass) or Card (Got it) dialog if one appeared after a
 * filler landing; returns when controls re-enable with no dialog. */
async function passIfOffered(page: Page) {
	await page.waitForFunction(
		() => {
			// Only count dismiss buttons inside an *open* dialog: closed
			// dialogs stay mounted briefly for the exit animation.
			const open = document.querySelector('[role="dialog"][data-state="open"]');
			const dismiss = open
				? [...open.querySelectorAll("button")].find((b) =>
						["Pass (Auction)", "Got it"].includes(b.textContent?.trim() ?? ""),
					)
				: undefined;
			const roll = [...document.querySelectorAll("button")].find((b) =>
				b.textContent?.includes("Roll Dice"),
			);
			return !!dismiss || (roll !== undefined && !roll.hasAttribute("disabled"));
		},
		null,
		{ timeout: 5000 },
	);
	for (const label of ["Pass (Auction)", "Got it"]) {
		const btn = openDialog(page).getByRole("button", { name: label, exact: true });
		if (await btn.isVisible()) {
			await btn.click();
			// Passing opens the Orbital Auction; drop out until it closes.
			for (let attempt = 0; attempt < 4; attempt++) {
				if ((await openDialog(page).count()) === 0) break;
				const drop = openDialog(page).locator('[data-testid="auction-drop"]');
				let visible = false;
				try {
					visible = await drop.isVisible();
				} catch {
					visible = false;
				}
				if (!visible) break;
				await drop.click();
			}
			await expect(openDialog(page)).toHaveCount(0);
			return;
		}
	}
}

test("buying a property shows ownership and deducts the price", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=3,2");
	await roll(page);
	await expectShipAt(page, 0, 5);
	await expect(openDialog(page)).toBeVisible();
	await page.getByRole("button", { name: /Buy for ¢100/ }).click();
	await expect(tile(page, "Mars")).toHaveAttribute("data-owner", "0");
	await expect(tile(page, "Mars")).toHaveAttribute("data-tier", "0");
	await expect(page.getByText(/Nova · ¢1400 · #5/)).toBeVisible();
	await expect(page.getByText(/bought Mars for ¢100/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("Escape dismisses a buy offer as a pass and re-enables controls", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=3,2");
	await roll(page);
	await expect(openDialog(page)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(openDialog(page)).toContainText("Orbital Auction");
	const drop = openDialog(page).locator('[data-testid="auction-drop"]');
	await expect(drop).toBeVisible();
	await drop.click();
	await expect(openDialog(page)).toHaveCount(0);
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	await expect(tile(page, "Mars")).not.toHaveAttribute("data-owner", /./);
	await expect(page.getByText(/Nova · ¢1500 · #5/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("overlay click dismisses a buy offer as a pass", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=3,2");
	await roll(page);
	await expect(openDialog(page)).toBeVisible();
	await page.mouse.click(8, 8);
	await expect(openDialog(page)).toContainText("Orbital Auction");
	const drop = openDialog(page).locator('[data-testid="auction-drop"]');
	await expect(drop).toBeVisible();
	await drop.click();
	await expect(openDialog(page)).toHaveCount(0);
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	expect(errors).toEqual([]);
});

test("Escape does not dismiss liquidation while rent is unpaid", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=1,2;1,2&credits=210,20");
	await roll(page); // P0 -> 3 Andromeda
	await page.getByRole("button", { name: /Buy for ¢200/ }).click();
	await endTurn(page);
	await roll(page); // P1 -> 3, owes ¢25 with ¢20
	await expect(openDialog(page)).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(openDialog(page)).toBeVisible();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeDisabled();
	await page.getByRole("button", { name: /Declare Bankruptcy/ }).click();
	await expect(page.getByText(/Victory!/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("passing leaves the property unowned", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=3,2");
	await roll(page);
	await expect(page.getByRole("button", { name: /^Pass/ })).toBeVisible();
	await page.getByRole("button", { name: /^Pass/ }).click();
	await expect(openDialog(page)).toContainText("Orbital Auction");
	const drop = openDialog(page).locator('[data-testid="auction-drop"]');
	await expect(drop).toBeVisible();
	await drop.click();
	await expect(openDialog(page)).toHaveCount(0);
	await expect(tile(page, "Mars")).not.toHaveAttribute("data-owner", /./);
	await expect(page.getByText(/Nova · ¢1500 · #5/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("unaffordable properties still offer a buy prompt (auction on pass)", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=3,2&credits=50,50");
	await roll(page);
	await expectShipAt(page, 0, 5);
	await expect(openDialog(page)).toBeVisible();
	await expect(openDialog(page).getByRole("button", { name: /Buy/ })).toBeDisabled();
	await page.getByRole("button", { name: /^Pass \(Auction\)$/ }).click();
	await expect(openDialog(page)).toContainText("Orbital Auction");
	const drop = openDialog(page).locator('[data-testid="auction-drop"]');
	await expect(drop).toBeVisible();
	await drop.click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	await expect(tile(page, "Mars")).not.toHaveAttribute("data-owner", /./);
	expect(errors).toEqual([]);
});

test("rent transfers automatically on landing", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=3,2;3,2");
	await roll(page);
	await page.getByRole("button", { name: /Buy for ¢100/ }).click();
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 5);
	await expect(page.getByText(/paid ¢6 rent to Nova/)).toBeVisible();
	await expect(page.getByText(/Nova · ¢1406 · #5/)).toBeVisible();
	await expect(page.getByText(/Vega · ¢1494 · #5/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("landing on your own planet builds an Outpost", async ({ page }) => {
	const errors = await collectErrors(page);
	// P1 lands on space 4 — pin a no-move Anomaly card.
	await launch(page, "dice=3,2;2,2;6,6;2,2;6,6;2,2;2,2&cards=anomaly:plasma-bloom");
	await roll(page);
	await page.getByRole("button", { name: /Buy for ¢100/ }).click();
	await endTurn(page);
	await roll(page); // P1 -> 4 (card)
	await dismissCardIfDrawn(page);
	await endTurn(page);
	await roll(page); // P0 -> 17 Sombrero
	await expect(page.getByRole("button", { name: /^Pass/ })).toBeVisible();
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P1 -> 8 Ceres
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P0 -> 1 Mercury
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P1 -> 10 Whirlpool
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P0 -> 5 Mars again
	await expectShipAt(page, 0, 5);
	await expect(page.getByRole("button", { name: /Build Outpost/ })).toBeVisible();
	await page.getByRole("button", { name: /Build Outpost/ }).click();
	await expect(tile(page, "Mars")).toHaveAttribute("data-tier", "1");
	await expect(tile(page, "Mars")).toContainText("⬢");
	// ¢1500 − ¢100 (Mars) + ¢200 (Earth pass) − ¢50 (Outpost) = ¢1550.
	await expect(page.getByText(/Nova · ¢1550 · #5/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("liquidation: mortgage to raise rent, then pay", async ({ page }) => {
	const errors = await collectErrors(page);
	// P0 hoards 3 Galaxies (Sombrero 3+ rent = ¢280); P1 spends an Earth
	// payout on Mercury, lands on Sombrero with ¢260, and must mortgage.
	await launch(
		page,
		// P1 lands on space 25 — pin a no-move Transmission card.
		"dice=1,2;1,1;3,4;5,6;3,4;6,6;2,2;1,1;2,2;1,1;2,2;6,6;1,1;2,2&credits=1500,200&cards=transmission:escape-thrusters",
	);
	await roll(page); // P0 -> 3 Andromeda
	await page.getByRole("button", { name: /Buy for ¢200/ }).click();
	await endTurn(page);
	await roll(page); // P1 -> 2 Venus
	await page.getByRole("button", { name: /Buy for ¢80/ }).click();
	await endTurn(page);
	await roll(page); // P0 -> 10 Whirlpool
	await page.getByRole("button", { name: /Buy for ¢220/ }).click();
	await endTurn(page);
	await roll(page); // P1 -> 13 Europa
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P0 -> 17 Sombrero (third Galaxy)
	await page.getByRole("button", { name: /Buy for ¢240/ }).click();
	await endTurn(page);
	await roll(page); // P1 -> 25 (card)
	await dismissCardIfDrawn(page);
	await endTurn(page);
	await roll(page); // P0 -> 19 Uranus
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P1 -> 27 The Moon
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P0 -> 11 (Transmission card)
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P1 -> 1 Mercury, +¢200 grant, buys it
	await page.getByRole("button", { name: /Buy for ¢60/ }).click();
	await endTurn(page);
	await roll(page); // P0 -> 9 Vesta
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P1 -> 13 Europa
	await passIfOffered(page);
	await endTurn(page);
	await roll(page); // P0 -> 10 Whirlpool (own Galaxy, filler)
	await endTurn(page);
	await roll(page); // P1 -> 17 Sombrero, owes ¢280 with ¢260
	await expectShipAt(page, 1, 17);
	await expect(openDialog(page)).toBeVisible();
	await page.getByRole("button", { name: /Mortgage ¢40/ }).click();
	await expect(page.getByRole("button", { name: /Pay ¢280 Rent/ })).toBeEnabled();
	await page.getByRole("button", { name: /Pay ¢280 Rent/ }).click();
	await expect(tile(page, "Venus")).toHaveAttribute("data-mortgaged", "true");
	await expect(page.getByText(/Vega · ¢20 · #17/)).toBeVisible();
	await expect(page.getByText(/paid ¢280 rent after liquidation/)).toBeVisible();
	await expect(page.getByText(/Nova · ¢\d+ · #\d+/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("bankruptcy skips the eliminated player — next captain rolls, not the debtor", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	// 3 players: P1 (Vega) cannot pay ¢25 rent on P0's Andromeda and
	// declares bankruptcy. The turn must pass to P2 (Orion) immediately:
	// no Victory (2 survivors), Roll Dice enabled for Orion, and Vega's
	// ship must stay put when the next roll happens (REV-6).
	await launch(page, "dice=1,2;1,2;3,2&credits=210,20,1500", 3);
	await roll(page); // P0 -> 3 Andromeda
	await page.getByRole("button", { name: /Buy for ¢200/ }).click();
	await endTurn(page);
	await roll(page); // P1 -> 3, owes ¢25 with ¢20
	await expect(openDialog(page)).toBeVisible();
	await page.getByRole("button", { name: /Declare Bankruptcy/ }).click();
	await expect(page.getByText(/Victory!/)).toHaveCount(0);
	await expect(openDialog(page)).toHaveCount(0);
	await expect(page.getByText(/Vega · ¢0 · #3/)).toBeVisible();
	await expect(page.getByText(/Orion · ¢1500 · #0/)).toBeVisible();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeEnabled();
	await roll(page); // must be Orion -> 5 Mars, not Vega moving again
	await expectShipAt(page, 1, 3);
	await expectShipAt(page, 2, 5);
	await expect(openDialog(page)).toBeVisible();
	await page.getByRole("button", { name: /Buy for ¢100/ }).click();
	await expect(tile(page, "Mars")).toHaveAttribute("data-owner", "2");
	await expect(page.getByText(/Orion · ¢1400 · #5/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("bankruptcy transfers the Galaxy and triggers Victory", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "dice=1,2;1,2&credits=210,20");
	await roll(page); // P0 -> 3 Andromeda
	await page.getByRole("button", { name: /Buy for ¢200/ }).click();
	await endTurn(page);
	await roll(page); // P1 -> 3, owes ¢25 with ¢20
	await expect(openDialog(page)).toBeVisible();
	await page.getByRole("button", { name: /Declare Bankruptcy/ }).click();
	await expect(openDialog(page)).toBeVisible();
	await expect(page.getByText(/Victory!/)).toBeVisible();
	await expect(page.getByText(/Nova is the last captain standing/)).toBeVisible();
	await expect(tile(page, "Andromeda")).toHaveAttribute("data-owner", "0");
	expect(errors).toEqual([]);
});
