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
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
	return errors;
}

async function settle(page: Page): Promise<void> {
	await expect(page.locator("[data-animating]")).toHaveAttribute("data-animating", "false");
}

/** Roll, then handle any pending dialog: buy or pass, build or decline. */
async function rollAndResolve(
	page: Page,
	action: "buy" | "pass" | "build" | "decline" = "pass",
): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	if (action === "buy") {
		await expect(page.getByTestId("buy-property")).toBeVisible();
		await page.getByTestId("buy-property").click();
	} else if (action === "pass") {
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
	} else if (action === "build") {
		await expect(page.getByTestId("build-upgrade")).toBeVisible();
		await page.getByTestId("build-upgrade").click();
	} else if (
		await page
			.getByTestId("decline-upgrade")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("decline-upgrade").click();
	}
	await settle(page);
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

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN" }).click();
	await settle(page);
}

test("buying Venus marks ownership and deducts price", async ({ page }) => {
	const errors = await startGame(page, "1,1");
	await rollAndResolve(page, "buy");
	await expect(page.locator('[data-index="2"]')).toHaveAttribute("data-owner", "p0");
	await expect(page.locator('[data-standings-player="p0"]')).toContainText("1,420 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("secured Venus");
	expect(errors).toEqual([]);
});

test("landing on another player's property pays rent automatically", async ({ page }) => {
	const errors = await startGame(page, "1,1,1,1");
	await rollAndResolve(page, "buy"); // p0 buys Venus (80)
	await endTurn(page);
	await rollAndResolve(page, "pass"); // p1 lands on Venus: base rent 40
	await expect(page.locator('[data-standings-player="p0"]')).toContainText("1,460 CR");
	await expect(page.locator('[data-standings-player="p1"]')).toContainText("1,460 CR");
	await expect(page.getByTestId("dispatch-log")).toContainText("rent transferred to VANGUARD-1");
	expect(errors).toEqual([]);
});

test("landing on own property offers an upgrade and locks it in on the tile", async ({ page }) => {
	// p0: Venus buy, 12 pass, 24 pass, Earth, Venus build.
	// p1 dummies: card, Ceres pass, Jupiter pass, Titan pass.
	const errors = await startGame(page, "1,1,2,2,5,5,2,2,6,6,2,2,2,2,2,2,1,1");
	await rollAndResolve(page, "buy");
	await endTurn(page);
	await rollAndResolve(page, "pass");
	await endTurn(page);
	await rollAndResolve(page, "pass");
	await endTurn(page);
	await rollAndResolve(page, "pass");
	await endTurn(page);
	await rollAndResolve(page, "pass");
	await endTurn(page);
	await rollAndResolve(page, "pass");
	await endTurn(page);
	await rollAndResolve(page, "pass");
	await endTurn(page);
	await rollAndResolve(page, "pass");
	await endTurn(page);
	await rollAndResolve(page, "build");
	await expect(page.locator('[data-index="2"]')).toHaveAttribute("data-upgrade-level", "1");
	await expect(page.locator('[data-standings-player="p0"]')).toContainText("1,580 CR");
	expect(errors).toEqual([]);
});
