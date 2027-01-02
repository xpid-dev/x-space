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

async function startGame(page: Page, dice: string): Promise<void> {
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

async function rollAndPass(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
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
	}
	if (
		await page
			.getByTestId("acknowledge-card")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("acknowledge-card").click();
	}
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

test("reload restores the saved match via Resume Game", async ({ page }) => {
	const errors = await trackErrors(page);
	await startGame(page, "2,3,1,1");
	await rollAndPass(page); // p0 -> sector 05
	await page.getByRole("button", { name: "END TURN" }).click();
	await expect(page.locator('[data-index="5"] [data-player="p0"]')).toHaveCount(1);

	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.locator('[data-index="5"] [data-player="p0"]')).toHaveCount(1);
	await expect(page.locator("[data-animating]")).toBeVisible();
	// Next active player is p1 (p0 ended their turn).
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
	expect(errors).toEqual([]);
});

test("Start New Game replaces the saved match", async ({ page }) => {
	const errors = await trackErrors(page);
	await startGame(page, "1,1");
	await rollAndPass(page); // p0 moves to sector 02
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	// Launching a fresh mission overwrites the save with the new round-1 game.
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-animating]")).toBeVisible();
	const saved = await page.evaluate(() =>
		JSON.parse(window.localStorage.getItem("x-space:save:v1") ?? "null"),
	);
	expect(saved?.version).toBe(3);
	expect(saved?.state.round).toBe(1);
	expect(saved?.state.currentPlayerIndex).toBe(0);
	expect(saved?.state.players[0].position).toBe(0);
	expect(errors).toEqual([]);
});

test("a corrupt save is discarded gracefully", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.addInitScript(() => {
		window.localStorage.setItem("x-space:save:v1", "{corrupt");
	});
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await expect(page.getByTestId("resume-game")).toHaveCount(0);
	expect(await page.evaluate(() => window.localStorage.getItem("x-space:save:v1"))).toBeNull();
	expect(errors).toEqual([]);
});

test("property inspector shows rent table and owner without disturbing the turn", async ({
	page,
}) => {
	const errors = await trackErrors(page);
	await startGame(page, "2,3");
	// Buy Mercury (sector 01) via dice 1+1? Use roll 2,3 -> sector 05; pass.
	await rollAndPass(page);
	const rollVisible = await page.getByRole("button", { name: "END TURN" }).isVisible();
	expect(rollVisible).toBe(true);

	await page.locator('[data-index="1"]').click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await expect(inspector).toContainText("Mercury");
	await expect(inspector).toContainText("Base rent");
	await expect(inspector).toContainText("Starbase");
	await expect(inspector).toContainText("Mortgage value");
	// Turn undisturbed: END TURN still available.
	await expect(page.getByRole("button", { name: "END TURN" })).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(inspector).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("inspector covers galaxies and the Black Hole", async ({ page }) => {
	const errors = await trackErrors(page);
	await startGame(page, "1,1");
	await page.locator('[data-index="3"]').click();
	const galaxy = page.getByTestId("property-inspector");
	await expect(galaxy).toContainText("Andromeda");
	await expect(galaxy).toContainText("Galaxies owned: 4");
	await page.keyboard.press("Escape");
	await page.locator('[data-index="14"]').click();
	const hole = page.getByTestId("property-inspector");
	await expect(hole).toContainText("Black Hole");
	await expect(hole).toContainText("50 CR");
	await page.keyboard.press("Escape");
	expect(errors).toEqual([]);
});

test("mute toggle persists across reload", async ({ page }) => {
	const errors = await trackErrors(page);
	await startGame(page, "1,1");
	const mute = page.getByTestId("mute-toggle");
	await expect(mute).toContainText("MUTE");
	await mute.click();
	await expect(mute).toContainText("UNMUTE");
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("mute-toggle")).toContainText("UNMUTE");
	expect(errors).toEqual([]);
});
