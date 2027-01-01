import { expect, type Page, test } from "@playwright/test";

// Reduced motion collapses choreography to instant updates, so settled
// positions are asserted with web-first retrying matchers (no blind sleeps).
test.use({ reducedMotion: "reduce" });

function token(page: Page, playerId: number) {
	return page.locator(`[data-player-id="${playerId}"]`);
}

async function launch(page: Page, dice: string) {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-space-index='0']")).toBeVisible();
	await expect(token(page, 0)).toHaveAttribute("data-position", "0");
}

async function rollAndEnd(page: Page) {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.getByRole("button", { name: "END TURN" })).toBeEnabled();
	await page.getByRole("button", { name: "END TURN" }).click();
}

async function endTurnOnly(page: Page) {
	await expect(page.getByRole("button", { name: "END TURN" })).toBeEnabled();
	await page.getByRole("button", { name: "END TURN" }).click();
}

test("setup is the first screen and launch opens the board", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await expect(page.locator("[data-space-index]")).toHaveCount(0);
	await page.getByRole("button", { name: "3 Players" }).click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-space-index]")).toHaveCount(28);
	await expect(token(page, 2)).toHaveAttribute("data-position", "0");
});

test("every tile shows its price/readout at every viewport", async ({ page }) => {
	await launch(page, "1,1");
	// Runs in both the desktop and 390x844 mobile projects: the readout
	// must be visible (not display:none) on phone-width tiles too.
	await expect(page.locator("[data-space-index='1'] .readout")).toBeVisible();
	await expect(page.locator("[data-space-index='1'] .readout")).toContainText("60 CR");
	await expect(page.locator("[data-space-index='3'] .readout")).toContainText("200 CR");
	await expect(page.locator("[data-space-index='7'] .readout")).toContainText("WARP");
	await expect(page.locator("[data-space-index='14'] .readout")).toContainText("TRAP");
	await expect(page.locator("[data-space-index='4'] .readout")).toContainText("ANOMALY");
});

test("wrap-around from 23 pays the Earth grant and lands on 0", async ({ page }) => {
	// P0: 12, P1: 2, P0: 11 -> 23, P1: 2, P0: 5 -> wraps to 0.
	await launch(page, "6,6,1,1,6,5,1,1,3,2");
	await rollAndEnd(page);
	await expect(token(page, 0)).toHaveAttribute("data-position", "12");
	await rollAndEnd(page);
	await rollAndEnd(page);
	await expect(token(page, 0)).toHaveAttribute("data-position", "23");
	await rollAndEnd(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "0");
	await expect(page.locator("[data-standings-player='0']")).toContainText("1,700 CR");
});

test("Wormhole Alpha warps 7 → 21", async ({ page }) => {
	await launch(page, "3,4,1,2");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "21");
	await expect(page.locator("[data-standings-player='0']")).toContainText("1,500 CR");
});

test("Wormhole Beta warps 21 → 7 with the Earth grant", async ({ page }) => {
	// P0: 12, P1: 2, P0: 9 -> 21 warps to 7.
	await launch(page, "6,6,1,1,4,5");
	await rollAndEnd(page);
	await expect(token(page, 0)).toHaveAttribute("data-position", "12");
	await rollAndEnd(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "7");
	await expect(page.locator("[data-standings-player='0']")).toContainText("1,700 CR");
});

test("Black Hole trap, then doubles escape and move", async ({ page }) => {
	// P0: 2, P1: 2, P0: 12 -> trap at 14; P1: 3; P0: doubles 6 -> 20.
	await launch(page, "1,1,1,1,6,6,1,2,3,3");
	await rollAndEnd(page);
	await rollAndEnd(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "14");
	await expect(page.locator("[data-standings-player='0']")).toContainText("TRAPPED");
	await endTurnOnly(page);
	await rollAndEnd(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "20");
	await expect(page.locator("[data-standings-player='0']")).not.toContainText("TRAPPED");
});

test("paid escape frees the ship for 50 CR without moving", async ({ page }) => {
	await launch(page, "1,1,1,1,6,6,1,2,1,2,1,2");
	await rollAndEnd(page);
	await rollAndEnd(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "14");
	await endTurnOnly(page);
	await rollAndEnd(page);
	await page.getByRole("button", { name: "Pay 50 CR — Escape" }).click();
	await expect(page.locator("[data-standings-player='0']")).toContainText("1,450 CR");
	await expect(token(page, 0)).toHaveAttribute("data-position", "14");
	await expect(page.getByRole("button", { name: "END TURN" })).toBeEnabled();
	await page.getByRole("button", { name: "END TURN" }).click();
	await rollAndEnd(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "17");
});

test("third failed escape roll auto-pays 50 CR", async ({ page }) => {
	// Trap, then three failed attempts interleaved with player 1 rolls.
	await launch(page, "1,1,1,1,6,6,1,1,1,2,1,1,1,2,1,1,1,2");
	await rollAndEnd(page);
	await rollAndEnd(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, 0)).toHaveAttribute("data-position", "14");
	await endTurnOnly(page);
	for (let attempt = 0; attempt < 3; attempt += 1) {
		await rollAndEnd(page); // player 1
		await page.getByRole("button", { name: "ROLL DICE" }).click(); // failed escape
		await expect(token(page, 0)).toHaveAttribute("data-position", "14");
		await page.getByRole("button", { name: "END TURN" }).click();
	}
	await expect(page.locator("[data-standings-player='0']")).toContainText("1,450 CR");
	await expect(page.locator("[data-standings-player='0']")).not.toContainText("TRAPPED");
});

test("normal motion settles on the final position without teleporting blindly", async ({
	page,
}) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/?dice=3,4");
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	// Web-first assertion waits through the dice tumble + hop choreography.
	await expect(token(page, 0)).toHaveAttribute("data-position", "21", { timeout: 5_000 });
});
