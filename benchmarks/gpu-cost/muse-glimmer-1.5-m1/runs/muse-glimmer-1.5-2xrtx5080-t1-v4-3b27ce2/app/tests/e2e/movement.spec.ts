import { expect, type Page, test } from "@playwright/test";

async function watchErrors(page: Page): Promise<string[]> {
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
	await expect(page.locator(".board")).toBeVisible();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
}

async function takeTurn(page: Page, expectedPosition: number, playerId = 0) {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
	await expect(page.locator(`.board [data-player-id="${playerId}"]`)).toHaveAttribute(
		"data-position",
		String(expectedPosition),
	);
	await page.getByRole("button", { name: "END TURN" }).click();
}

test.beforeEach(async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "reduce" });
});

test("opens on the Setup screen and launches a 2-player match", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "1,2");
	await expect(page.locator('.board [data-player-id="0"]')).toHaveAttribute("data-position", "0");
	await expect(page.locator('.board [data-player-id="1"]')).toHaveAttribute("data-position", "0");
	expect(errors).toEqual([]);
});

test("moves by the rolled dice", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "1,2,3,3");
	await takeTurn(page, 3, 0);
	await takeTurn(page, 6, 1);
	expect(errors).toEqual([]);
});

test("wraps around the ring and credits the Earth grant", async ({ page }) => {
	const errors = await watchErrors(page);
	// P1: 12 -> 24 -> 26 -> 2 (wrap); P2 rolls 1,1 three times.
	await launch(page, "6,6,1,1,6,6,1,1,1,1,1,1,2,2");
	await takeTurn(page, 12, 0);
	await takeTurn(page, 2, 1);
	await takeTurn(page, 24, 0);
	await takeTurn(page, 4, 1);
	await takeTurn(page, 26, 0);
	await takeTurn(page, 6, 1);
	await takeTurn(page, 2, 0);
	await expect(page.locator(".standings li").first()).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("warps through both wormholes, paying Earth only on the Beta route", async ({ page }) => {
	const errors = await watchErrors(page);
	// P1: 7->21 (Alpha), 21+12=5 (+200), +12=17, +2=19, +2=21->7 (+200). P2: 1,1 x5.
	await launch(page, "3,4,1,1,6,6,1,1,6,6,1,1,1,1,1,1,1,1,1,1");
	await takeTurn(page, 21, 0);
	await takeTurn(page, 2, 1);
	await takeTurn(page, 5, 0);
	await takeTurn(page, 4, 1);
	await takeTurn(page, 17, 0);
	await takeTurn(page, 6, 1);
	await takeTurn(page, 19, 0);
	await takeTurn(page, 8, 1);
	await takeTurn(page, 7, 0);
	await expect(page.locator(".standings li").first()).toContainText("1,900 CR");
	expect(errors).toEqual([]);
});

test("traps on the Black Hole and releases on doubles", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "6,6,1,1,1,1,1,1,2,2");
	await takeTurn(page, 12, 0);
	await takeTurn(page, 2, 1);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
	await expect(page.locator('.board [data-player-id="0"]')).toHaveAttribute("data-position", "14");
	await expect(page.getByText(/BLACK HOLE/)).toBeVisible();
	await page.getByRole("button", { name: "END TURN" }).click();
	await takeTurn(page, 4, 1);
	await takeTurn(page, 18, 0);
	expect(errors).toEqual([]);
});

test("pays 50 CR fuel to escape after a failed trapped roll", async ({ page }) => {
	const errors = await watchErrors(page);
	await launch(page, "6,6,1,1,1,1,1,1,1,2");
	await takeTurn(page, 12, 0);
	await takeTurn(page, 2, 1);
	await takeTurn(page, 14, 0);
	await takeTurn(page, 4, 1);
	// Trapped P1 rolls non-doubles, stays at 14, then pays fuel.
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator(".board")).toHaveAttribute("data-settled", "true");
	await expect(page.locator('.board [data-player-id="0"]')).toHaveAttribute("data-position", "14");
	await page.getByRole("button", { name: /PAY 50 CR/ }).click();
	await expect(page.locator(".standings li").first()).toContainText("1,450 CR");
	await expect(page.getByText(/BLACK HOLE/)).toHaveCount(0);
	await page.getByRole("button", { name: "END TURN" }).click();
	expect(errors).toEqual([]);
});
