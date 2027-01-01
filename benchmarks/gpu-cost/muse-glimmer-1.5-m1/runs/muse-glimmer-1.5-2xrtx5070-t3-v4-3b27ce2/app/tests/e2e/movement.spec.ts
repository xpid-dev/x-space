import { expect, type Page, test } from "@playwright/test";

async function watchErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string): Promise<void> {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByLabel("Command Deck")).toBeVisible();
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
}

async function tokenAt(page: Page, player: number, position: number): Promise<void> {
	await expect(
		page.locator(`[data-player="${player}"][data-position="${position}"]`),
	).toBeVisible();
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: "Roll Dice" }).click();
}

test("movement: seeded roll settles on expected tile", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "3,4;1,1");
	await roll(page);
	// 3+4=7 lands on Wormhole Alpha, warps to 21.
	await tokenAt(page, 0, 21);
	expect(errors).toEqual([]);
});

test("wrap-around pays Earth and settles", async ({ page }) => {
	const errors = await watchErrors(page);
	// P1: 6+6=12 -> 12; P2: 6+6=12 -> 12; P1: 6+6=12 -> 24; P2: 6+6=12 -> 24;
	// P1: 6+6=12 -> 8 (24+12=36 wraps, +200); P2: endTurn chain handled below.
	await launch(page, "6,6;6,6;6,6;6,6;6,6;1,1");
	for (let i = 0; i < 4; i++) {
		await roll(page);
		await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
		await page.getByRole("button", { name: "End Turn" }).click();
	}
	await roll(page);
	await tokenAt(page, 0, 8);
	await expect(page.getByText("Earth Flyby")).toBeVisible();
	expect(errors).toEqual([]);
});

test("wormhole Beta warps 21 -> 7 with Earth payout", async ({ page }) => {
	const errors = await watchErrors(page);
	// P1: 6+6=12 -> 12; P2: 1+1=2 -> 2; P1: 6+3=9 -> 21 -> warp 7 (+200).
	await launch(page, "6,6;1,1;6,3");
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await tokenAt(page, 0, 7);
	expect(errors).toEqual([]);
});

test("black hole trap, then doubles escape", async ({ page }) => {
	const errors = await watchErrors(page);
	// P1: 6+6=12 -> 12; P2: 1+1=2 -> 2; P1: 1+1=2 -> 14 trapped;
	// P2: 1+1=2 -> 4; P1: 3+3 doubles -> 20.
	await launch(page, "6,6;1,1;1,1;1,1;3,3");
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await tokenAt(page, 0, 14);
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await tokenAt(page, 0, 20);
	expect(errors).toEqual([]);
});

test("QA-1: every tile name is fully visible, no clipped tile content", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "1,1");
	// Both Subspace Transmission tiles show their full name.
	await expect(page.getByText("Subspace Transmission", { exact: true })).toHaveCount(2);
	// No tile *name* scrolls past its client box (the QA-1 clipping signal:
	// names must wrap inside the tile, not overflow it).
	const clipped = await page.evaluate(() =>
		[...document.querySelectorAll(".tile .name")]
			.filter((el) => el.scrollWidth > el.clientWidth + 1)
			.map((el) => el.closest(".tile")?.getAttribute("data-space")),
	);
	expect(clipped).toEqual([]);
	expect(errors).toEqual([]);
});

test("QA-2: END TURN becomes the primary (Ion Cyan) CTA after a roll", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "3,4");
	const endTurn = page.getByRole("button", { name: "End Turn" });
	const roll = page.getByRole("button", { name: "Roll Dice" });
	// Pre-roll: ROLL is primary, END TURN is the dark secondary.
	await expect(roll).toBeEnabled();
	await expect(endTurn).toBeDisabled();
	await expect(roll).toHaveCSS("background-color", "rgb(75, 225, 255)");
	await expect(endTurn).not.toHaveCSS("background-color", "rgb(75, 225, 255)");
	await roll.click();
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	// Post-roll: the single primary switches to END TURN.
	await expect(endTurn).toBeEnabled();
	await expect(roll).toBeDisabled();
	await expect(endTurn).toHaveCSS("background-color", "rgb(75, 225, 255)");
	await expect(roll).not.toHaveCSS("background-color", "rgb(75, 225, 255)");
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });
	test("REV-1: Earth-flyby badge does not latch when the next roll starts immediately", async ({
		page,
	}) => {
		const errors = await watchErrors(page);
		// P1: 12 -> 12, P2: 2 -> 2, P1: 12 -> 24, P2: 2 -> 4, P1: 12 -> 8 (wrap, +200).
		await launch(page, "6,6;1,1;6,6;1,1;6,6;1,1");
		for (let i = 0; i < 4; i++) {
			await roll(page);
			await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
			await page.getByRole("button", { name: "End Turn" }).click();
		}
		await roll(page);
		await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
		await expect(page.locator('[data-space="0"] .flyby')).toHaveCount(1);
		// Start the next roll inside the badge's 700ms window; the badge
		// must still clear, not latch for the rest of the match.
		await page.getByRole("button", { name: "End Turn" }).click();
		await roll(page);
		await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
		await expect(page.locator('[data-space="0"] .flyby')).toHaveCount(0);
		expect(errors).toEqual([]);
	});
});

test("black hole paid escape moves normally afterwards", async ({ page }) => {
	const errors = await watchErrors(page);
	// P1: 6+6=12; P2: 1+1=2; P1: 1+1=2 -> trapped 14; P2: 1+1=4; P1 pays 50, then 2+2=4 -> 18.
	await launch(page, "6,6;1,1;1,1;1,1;2,2");
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await tokenAt(page, 0, 14);
	await page.getByRole("button", { name: "End Turn" }).click();
	await roll(page);
	await expect(page.locator(".board-frame")).toHaveAttribute("data-choreography", "settled");
	await page.getByRole("button", { name: "End Turn" }).click();
	await page.getByRole("button", { name: /Pay 50 credits/ }).click();
	await roll(page);
	await tokenAt(page, 0, 18);
	expect(errors).toEqual([]);
});
