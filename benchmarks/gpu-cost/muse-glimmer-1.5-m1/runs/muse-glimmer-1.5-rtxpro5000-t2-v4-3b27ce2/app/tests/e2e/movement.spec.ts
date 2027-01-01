import { expect, type Page, test } from "@playwright/test";

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string) {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
}

async function rollAndSettle(page: Page, playerId: number, expectedPosition: number) {
	const rollBtn = page.getByRole("button", { name: "ROLL DICE" });
	await rollBtn.click();
	const standing = page.locator(`.standing[data-player-id="${playerId}"]`);
	await expect(standing).toHaveAttribute("data-player-position", String(expectedPosition));
	// Re-enabled only after the full choreography settles.
	await expect(rollBtn).toBeEnabled();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

async function endTurn(page: Page) {
	await page.getByRole("button", { name: "END TURN" }).click();
}

test("setup is first, then a normal roll moves the active ship", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, "1,2");
	await rollAndSettle(page, 0, 3);
	expect(errors).toEqual([]);
});

test("wrap-around from 26 to 2 grants the Earth payout", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, "6,6,1,1,6,6,1,2,1,1,1,1,2,2");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 24);
	await endTurn(page);
	await rollAndSettle(page, 1, 5);
	await endTurn(page);
	await rollAndSettle(page, 0, 26);
	await endTurn(page);
	await rollAndSettle(page, 1, 21); // player 1 warps 7 -> 21 on the way
	await endTurn(page);
	await rollAndSettle(page, 0, 2);
	await expect(page.locator('.standing[data-player-id="0"]')).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 to 21", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, "3,4");
	await rollAndSettle(page, 0, 21);
	expect(errors).toEqual([]);
});

test("Wormhole Beta warps 21 to 7 and grants the Earth payout", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, "6,6,1,1,6,1,1,2,1,1");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 19);
	await endTurn(page);
	await rollAndSettle(page, 1, 5);
	await endTurn(page);
	await rollAndSettle(page, 0, 7);
	await expect(page.locator('.standing[data-player-id="0"]')).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("Black Hole traps, non-doubles stay, doubles release", async ({ page }) => {
	const errors = collectErrors(page);
	await launch(page, "6,6,1,1,1,1,1,2,1,2,1,1,2,2");
	await rollAndSettle(page, 0, 12);
	await endTurn(page);
	await rollAndSettle(page, 1, 2);
	await endTurn(page);
	await rollAndSettle(page, 0, 14);
	await expect(page.locator('.standing[data-player-id="0"]')).toContainText("BLACK HOLE");
	await endTurn(page);
	await rollAndSettle(page, 1, 5);
	await endTurn(page);
	await rollAndSettle(page, 0, 14); // non-doubles: stay trapped
	await endTurn(page);
	await rollAndSettle(page, 1, 21); // warps 7 -> 21, irrelevant to player 0
	await endTurn(page);
	await rollAndSettle(page, 0, 18); // doubles 2+2 release and move
	expect(errors).toEqual([]);
});
