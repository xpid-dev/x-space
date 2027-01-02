import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

async function trackErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startGame(page: Page, dice: string): Promise<string[]> {
	const errors = await trackErrors(page);
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toBeVisible();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	return errors;
}

async function settle(page: Page): Promise<void> {
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

async function rollAndSettle(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	// M2: landing on an unowned purchasable space prompts Buy/Pass — pass here
	// so movement tests stay focused on movement.
	if (
		await page
			.getByTestId("pass-property")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("pass-property").click();
		// Passing now opens an Orbital Auction: drop out until it closes.
		while (
			await page
				.getByTestId("auction-drop")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("auction-drop").click();
		}
		await settle(page);
	}
	if (
		await page
			.getByTestId("acknowledge-card")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("acknowledge-card").click();
		await settle(page);
	}
}

async function endTurnAndSettle(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
	await settle(page);
}

function tokenAt(page: Page, index: number, player = "p0") {
	return page.locator(`[data-index="${index}"] [data-player="${player}"]`);
}

test("setup is the first screen and movement advances clockwise", async ({ page }) => {
	const errors = await startGame(page, "2,3,4,2");
	await expect(tokenAt(page, 0)).toHaveCount(1);
	await rollAndSettle(page);
	await expect(tokenAt(page, 5)).toHaveCount(1);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await expect(tokenAt(page, 6, "p1")).toHaveCount(1);
	expect(errors).toEqual([]);
});

test("wrap-around from 26 pays the Earth grant", async ({ page }) => {
	// p0: 12 -> 22 -> 26; p1 dummies 3, 3, 3; p0: 4 wraps to 2 (+200 CR).
	const errors = await startGame(page, "6,6,1,2,5,5,1,2,1,3,1,2,2,2");
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await expect(tokenAt(page, 2)).toHaveCount(1);
	await expect(page.locator('[data-standings-player="p0"]')).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 to 21 without an Earth grant", async ({ page }) => {
	const errors = await startGame(page, "3,4");
	await rollAndSettle(page);
	await expect(tokenAt(page, 21)).toHaveCount(1);
	await expect(tokenAt(page, 7)).toHaveCount(0);
	await expect(page.locator('[data-standings-player="p0"]')).toContainText("1,500 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 to 7 and pays the Earth grant", async ({ page }) => {
	// p0: 12, then 9 lands on 21 -> warp to 7 (+200 CR). p1 dummy 3.
	const errors = await startGame(page, "6,6,1,2,4,5");
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await expect(tokenAt(page, 7)).toHaveCount(1);
	await expect(page.locator('[data-standings-player="p0"]')).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, failed rolls stay, doubles escape", async ({ page }) => {
	// p0: 12, then doubles 1,1 -> 14 trapped. p1 dummies 3. p0 failed 1,2 stays.
	// p1 dummy. p0 doubles 3,3 -> 20 (avoids the card space at 18).
	const errors = await startGame(page, "6,6,1,2,1,1,1,2,1,2,2,2,3,3");
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await expect(tokenAt(page, 14)).toHaveCount(1);
	await expect(page.getByText("Black Hole", { exact: true }).first()).toBeVisible();
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await expect(tokenAt(page, 14)).toHaveCount(1);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await expect(tokenAt(page, 20)).toHaveCount(1);
	expect(errors).toEqual([]);
});

test("paying thruster fuel releases a trapped ship", async ({ page }) => {
	// p0: 12, then 1,1 -> 14 trapped. p1 dummy. p0 pays 50 CR, then rolls 2,3 -> 19.
	const errors = await startGame(page, "6,6,1,2,1,1,1,2,2,3");
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await expect(tokenAt(page, 14)).toHaveCount(1);
	await endTurnAndSettle(page);
	await rollAndSettle(page);
	await endTurnAndSettle(page);
	await expect(tokenAt(page, 14)).toHaveCount(1);
	await page.getByTestId("pay-fuel").click();
	await expect(page.locator('[data-standings-player="p0"]')).toContainText("1,450 CR");
	await rollAndSettle(page);
	await expect(tokenAt(page, 19)).toHaveCount(1);
	expect(errors).toEqual([]);
});
