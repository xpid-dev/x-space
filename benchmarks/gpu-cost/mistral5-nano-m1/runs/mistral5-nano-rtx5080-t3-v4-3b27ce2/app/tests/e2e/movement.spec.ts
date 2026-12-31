import { expect, type Page, test } from "@playwright/test";

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
	errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	await page.emulateMedia({ reducedMotion: "reduce" });
});

test.afterEach(() => {
	expect(errors).toEqual([]);
});

async function launch(page: Page, dice = ""): Promise<void> {
	await page.goto(dice ? `/?dice=${dice}` : "/");
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator(".board-stage")).toBeVisible();
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
}

async function roll(page: Page, playerId: number, position: number): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator(`[data-ship="${playerId}"]`)).toHaveAttribute(
		"data-position",
		String(position),
	);
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
}

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN", exact: true }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE", exact: true })).toBeVisible();
	await expect(page.locator(".dice-tray")).toHaveAttribute("data-dice", "pending");
}

async function rollAndEnd(page: Page, playerId: number, position: number): Promise<void> {
	await roll(page, playerId, position);
	await endTurn(page);
}

test("wrap-around crosses Earth and credits the active commander", async ({ page }) => {
	await launch(page, "6:6,1:1,6:6,1:1,1:1,1:1,2:2");
	await rollAndEnd(page, 0, 12);
	await rollAndEnd(page, 1, 2);
	await rollAndEnd(page, 0, 24);
	await rollAndEnd(page, 1, 4);
	await rollAndEnd(page, 0, 26);
	await rollAndEnd(page, 1, 6);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator(".token-layer [data-earth-flyby]")).toContainText("+200 CR");
	await expect(page.locator('[data-space="0"]')).toHaveAttribute("data-effect", "earth");
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-ship="0"]')).toHaveAttribute("data-position", "2");
	await expect(page.locator(".credit-badge")).toHaveText("1,700 CR");
	await expect(page.locator(".dispatch-log")).toContainText("Earth Flyby");
});

test("Wormhole Alpha warps to Beta without a recursive warp", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await launch(page, "3:4");
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-ship="0"]')).toHaveAttribute("data-special", "warp");
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
	await expect(page.locator(".dispatch-log")).toContainText("warped");
	await expect(page.locator('[data-ship="0"]')).toHaveAttribute("data-position", "21");
});

test("Wormhole Beta warps to Alpha and awards the Earth crossing", async ({ page }) => {
	await launch(page, "4:5,1:1,6:6");
	await rollAndEnd(page, 0, 9);
	await rollAndEnd(page, 1, 2);
	await roll(page, 0, 7);
	await expect(page.locator(".credit-badge")).toHaveText("1,700 CR");
	await expect(page.locator(".dispatch-log")).toContainText("warped");
});

test("Black Hole captures and doubles release the ship", async ({ page }) => {
	await launch(page, "1:1,1:1,6:6,1:1,2:2");
	await rollAndEnd(page, 0, 2);
	await rollAndEnd(page, 1, 2);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-ship="0"]')).toHaveAttribute("data-special", "capture");
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-ship="0"]')).toHaveAttribute("data-position", "14");
	await expect(page.locator('[data-ship="0"] .ship-token__body.orbital')).toBeVisible();
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.getByRole("button", { name: /BURN 50 CR FUEL/i })).toHaveCount(0);
	await endTurn(page);
	await rollAndEnd(page, 1, 4);
	await roll(page, 0, 18);
	await expect(page.locator(".fleet-seat i")).toHaveCount(0);
});

test("Black Hole fuel payment releases without moving on a later trapped turn", async ({
	page,
}) => {
	await launch(page, "1:1,1:1,6:6,1:1,1:1");
	await rollAndEnd(page, 0, 2);
	await rollAndEnd(page, 1, 2);
	await roll(page, 0, 14);
	await expect(page.getByRole("button", { name: /BURN 50 CR FUEL/i })).toHaveCount(0);
	await endTurn(page);
	await rollAndEnd(page, 1, 4);
	await expect(page.getByRole("button", { name: /BURN 50 CR FUEL/i })).toBeVisible();
	await page.getByRole("button", { name: /BURN 50 CR FUEL/i }).click();
	await expect(page.locator('[data-ship="0"]')).toHaveAttribute("data-position", "14");
	await expect(page.locator(".credit-badge")).toHaveText("1,450 CR");
	await expect(page.getByRole("button", { name: "END TURN", exact: true })).toBeVisible();
});

test("reduced motion settles a roll immediately", async ({ page }) => {
	await launch(page, "6:6");
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-ship="0"]')).toHaveAttribute("data-position", "12");
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
});

test("normal motion tumbles, preserves the token node, and settles", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await launch(page, "1:1");
	const token = page.locator('[data-ship="0"]');
	await token.evaluate((element) => element.setAttribute("data-identity", "persistent"));
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-rolling="true"]')).toBeVisible();
	await expect(page.locator(".board-stage")).toHaveAttribute("data-settled", "true");
	await expect(token).toHaveAttribute("data-position", "2");
	await expect(token).toHaveAttribute("data-identity", "persistent");
});

test("New Game cancels an in-flight roll cleanly", async ({ page }) => {
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await launch(page, "1:1");
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await page.getByRole("button", { name: "NEW GAME", exact: true }).click();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/i })).toBeVisible();
	await expect(page.locator(".board-stage")).toHaveCount(0);
});
