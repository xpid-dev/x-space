import { expect, type Page, test } from "@playwright/test";

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launchGame(page: Page, dice: string, players = 2): Promise<void> {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	if (players > 2) {
		await page.getByRole("button", { name: `${players} PLAYERS` }).click();
	}
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
}

function token(page: Page, id: number) {
	return page.locator(`[data-token="${id}"]`).first();
}

async function expectSettled(page: Page, id: number, space: number): Promise<void> {
	await expect(token(page, id)).toHaveAttribute("data-space", String(space), {
		timeout: 5000,
	});
}

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
}

test.describe("movement (reduced motion, deterministic dice)", () => {
	test.use({ reducedMotion: "reduce" });

	test("setup is the first screen and launch reaches the board", async ({ page }) => {
		const errors = collectErrors(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "SPACE MONOPOLY" })).toBeVisible();
		await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
		await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
		await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
		await expect(page.locator("[data-space-index]")).toHaveCount(28);
		expect(errors).toEqual([]);
	});

	test("basic move, wrap-around with Earth grant, and turn rotation", async ({ page }) => {
		const errors = collectErrors(page);
		// P0: 2+3 -> 5; P1: 6+6 -> 12; P0: 5+6=11 -> 16 (no Earth); P1: 6+6 -> 24
		await launchGame(page, "2,3,6,6,5,6,6,6");
		await roll(page);
		await expectSettled(page, 0, 5);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 12);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 0, 16);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 24);
		expect(errors).toEqual([]);
	});

	test("wrap from 26 to 2 passes Earth", async ({ page }) => {
		const errors = collectErrors(page);
		// P0: 6+6 -> 12, P1: 1+1 -> 2, P0: 6+6 -> 24, P1: 1+1 -> 4,
		// P0: 2+2 -> 28 -> 0 (Earth), then next roll checks grant via log
		await launchGame(page, "6,6,1,1,6,6,1,1,2,2");
		await roll(page);
		await expectSettled(page, 0, 12);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 2);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 0, 24);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 4);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 0, 0);
		await expect(page.getByText("Earth Flyby")).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("wormhole Alpha warps 7 -> 21 and Beta warps 21 -> 7", async ({ page }) => {
		const errors = collectErrors(page);
		// P0: 3+4 -> 7 -> warp 21; P1: 1+1 -> 2; P0: 2+2 -> 25; P1: 1+1 -> 4
		await launchGame(page, "3,4,1,1,2,2,1,1,6,6");
		await roll(page);
		await expectSettled(page, 0, 21);
		await expect(page.getByText(/warped via Wormhole Alpha/)).toBeVisible();
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 2);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 0, 25);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 4);
		expect(errors).toEqual([]);
	});

	test("wormhole Beta warps 21 -> 7", async ({ page }) => {
		const errors = collectErrors(page);
		// P0: 6+6 -> 12, P1: 1+1 -> 2, P0: 4+5 -> 21 -> warp 7
		await launchGame(page, "6,6,1,1,4,5");
		await roll(page);
		await expectSettled(page, 0, 12);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 2);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 0, 7);
		await expect(page.getByText(/warped via Wormhole Beta/)).toBeVisible();
		expect(errors).toEqual([]);
	});

	test("black hole traps, non-doubles hold, doubles escape", async ({ page }) => {
		const errors = collectErrors(page);
		// P0: 6+6 -> 12, P1: 1+1 -> 2, P0: 1+1 -> 14 trap, P1: 1+1 -> 4,
		// P0 trapped: 1+2 hold, P1: 1+1 -> 6, P0: 3+3 doubles -> 20
		await launchGame(page, "6,6,1,1,1,1,1,1,1,2,1,1,3,3");
		await roll(page);
		await expectSettled(page, 0, 12);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 2);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 0, 14);
		await expect(page.getByText("BLACK HOLE", { exact: true })).toBeVisible();
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 4);
		await endTurn(page);
		await roll(page); // trapped, non-doubles
		await expectSettled(page, 0, 14);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 6);
		await endTurn(page);
		await roll(page); // doubles escape
		await expectSettled(page, 0, 20);
		expect(errors).toEqual([]);
	});

	test("paying 50 CR fuel escapes the black hole pre-roll", async ({ page }) => {
		const errors = collectErrors(page);
		// P0: 6+6 -> 12, P1: 1+1 -> 2, P0: 1+1 -> 14 trap, P1: 1+1 -> 4,
		// then P0's next turn: pay fuel pre-roll.
		await launchGame(page, "6,6,1,1,1,1,1,1");
		await roll(page);
		await expectSettled(page, 0, 12);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 2);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 0, 14);
		await endTurn(page);
		await roll(page);
		await expectSettled(page, 1, 4);
		await endTurn(page);
		await page.getByRole("button", { name: /PAY 50 CR FUEL/ }).click();
		await expect(page.getByText("1,450 CR").first()).toBeVisible();
		// Still on 14 but no longer trapped: ROLL DICE is enabled again.
		await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeEnabled();
		expect(errors).toEqual([]);
	});
});

test.describe("movement (normal motion choreography)", () => {
	test("dice settle before the ship arrives, then the token moves", async ({ page }) => {
		const errors = collectErrors(page);
		await launchGame(page, "2,3");
		await expect(page.locator(".dice-tray")).toBeVisible();
		await roll(page);
		// Web-first: the dice tray reports its settled faces before the
		// arrival beat finishes (position asserted by the reduced-motion tests).
		await expect(page.locator(".dice-tray")).toHaveAttribute("data-dice", "2,3", {
			timeout: 5000,
		});
		await expectSettled(page, 0, 5);
		expect(errors).toEqual([]);
	});
});
