import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string, count = 2, cards?: string) {
	await page.goto(`/?dice=${dice}${cards ? `&cards=${cards}` : ""}`);
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: String(count), exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	await expect(page.getByRole("button", { name: /Roll Dice/i })).toBeVisible();
}

function ship(page: Page, id: number) {
	return page.locator(`span[data-player="${id}"]`);
}

async function expectShipAt(page: Page, id: number, space: number) {
	await expect(ship(page, id)).toHaveAttribute("data-space", String(space), { timeout: 5000 });
}

async function roll(page: Page) {
	await page.getByRole("button", { name: /Roll Dice/i }).click();
	await resolveOffer(page);
}

async function endTurn(page: Page) {
	await page.getByRole("button", { name: /End Turn/i }).click();
}

/** Dismiss a Buy/Upgrade offer (Pass/Skip/Got it) if one opened after a
 * roll settles; returns immediately once controls re-enable without one. */
async function resolveOffer(page: Page) {
	await page.waitForFunction(
		() => {
			// Only count dismiss buttons inside an *open* dialog: closed
			// dialogs stay mounted briefly for the exit animation.
			const open = document.querySelector('[role="dialog"][data-state="open"]');
			const dismiss = open
				? [...open.querySelectorAll("button")].find((b) =>
						["Pass (Auction)", "Skip", "Got it"].includes(b.textContent?.trim() ?? ""),
					)
				: undefined;
			const end = [...document.querySelectorAll("button")].find((b) =>
				b.textContent?.includes("End Turn"),
			);
			return !!dismiss || (end !== undefined && !end.hasAttribute("disabled"));
		},
		null,
		{ timeout: 5000 },
	);
	let passed = false;
	for (const label of ["Pass (Auction)", "Skip", "Got it"]) {
		const btn = page
			.locator('[role="dialog"][data-state="open"]')
			.getByRole("button", { name: label, exact: true });
		if (await btn.isVisible()) {
			passed = label === "Pass (Auction)";
			await btn.click();
			break;
		}
	}
	// Passing opens an Orbital Auction; drop out until it closes.
	if (passed) {
		const drop = page
			.locator('[role="dialog"][data-state="open"]')
			.locator('[data-testid="auction-drop"]');
		await expect(drop).toBeVisible();
		for (let attempt = 0; attempt < 4; attempt++) {
			if ((await page.locator('[role="dialog"][data-state="open"]').count()) === 0) break;
			await expect(drop).toBeVisible();
			await drop.click();
		}
	}
	await expect(page.locator('[role="dialog"][data-state="open"]')).toHaveCount(0);
}

test("setup is first; ships start on Earth in 2×2 sub-grids", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await page.getByRole("button", { name: "4", exact: true }).click();
	await page.getByRole("button", { name: /Launch Match/i }).click();
	for (const id of [0, 1, 2, 3]) await expectShipAt(page, id, 0);
	await expect(page.locator("[data-space-name]")).toHaveCount(28);
	expect(errors).toEqual([]);
});

test("movement and turn rotation", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "3,2;1,2");
	await roll(page);
	await expectShipAt(page, 0, 5);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 3);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth + 2,
	);
	expect(overflow).toBe(false);
	expect(errors).toEqual([]);
});

test("wormhole Alpha warps 7 → 21", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "3,4");
	await roll(page);
	await expectShipAt(page, 0, 21);
	await expect(page.getByText(/Warped 7 → 21/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("wormhole Beta warps 21 → 7 with Earth payout", async ({ page }) => {
	const errors = await collectErrors(page);
	// P0: 12 → 19 → 21 (Beta); P1 filler rolls in between. P1 lands on
	// space 4 — pin a no-move Anomaly card so the dice sequence stays valid.
	await launch(page, "6,6;1,1;3,4;1,1;1,1", 2, "anomaly:plasma-bloom");
	await roll(page);
	await expectShipAt(page, 0, 12);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 2);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 19);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 4);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 7);
	await expect(page.getByText(/Warped 21 → 7/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("wrap-around 26 → 2 pays the +200 Earth payout", async ({ page }) => {
	const errors = await collectErrors(page);
	// P0 skips every corner: 0 → 12 → 24 → 26 → (1,3) → 2, crossing Earth.
	// P1 filler rolls move 2 each and never land on a corner.
	// P1 lands on space 4 — pin a no-move Anomaly card.
	await launch(page, "6,6;1,1;6,6;1,1;1,1;1,1;1,3", 2, "anomaly:plasma-bloom");
	await roll(page);
	await expectShipAt(page, 0, 12);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 2);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 24);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 4);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 26);
	// No payout yet: the grant is earned only by crossing Space 0.
	await expect(page.getByText(/Nova · ¢1500 · #26/)).toBeVisible();
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 6);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 2);
	await expect(page.getByText(/Mission Grant \+¢200!/)).toBeVisible();
	await expect(page.getByText(/passed Earth \(\+¢200\) → space 2/)).toBeVisible();
	await expect(page.getByText(/Nova · ¢1700 · #2/)).toBeVisible();
	expect(errors).toEqual([]);
});

test("Black Hole traps, then doubles escape", async ({ page }) => {
	const errors = await collectErrors(page);
	// P0: 12 → 14 (trap) → stays on 2+3 → escapes on 3+3 to 20. P1 filler rolls.
	await launch(page, "6,6;1,1;1,1;2,3;2,3;3,3;3,3");
	await roll(page);
	await expectShipAt(page, 0, 12);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 2);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 14);
	await expect(page.getByText(/Black Hole · turn/)).toBeVisible();
	await endTurn(page);
	await roll(page); // P1
	await endTurn(page);
	await roll(page); // P0 non-doubles: stays trapped
	await expectShipAt(page, 0, 14);
	await endTurn(page);
	await roll(page); // P1
	await endTurn(page);
	await roll(page); // P0 doubles: escapes to 20
	await expectShipAt(page, 0, 20);
	expect(errors).toEqual([]);
});

test("paid fuel escape frees a trapped player", async ({ page }) => {
	const errors = await collectErrors(page);
	await launch(page, "6,6;1,1;1,1");
	await roll(page);
	await expectShipAt(page, 0, 12);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 1, 2);
	await endTurn(page);
	await roll(page);
	await expectShipAt(page, 0, 14);
	await expect(page.getByRole("button", { name: /Pay ¢50 Fuel/i })).toBeVisible();
	await page.getByRole("button", { name: /Pay ¢50 Fuel/i }).click();
	await expect(page.getByText(/paid ¢50 fuel/i)).toBeVisible();
	expect(errors).toEqual([]);
});
