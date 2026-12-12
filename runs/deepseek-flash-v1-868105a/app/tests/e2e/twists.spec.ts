import { expect, type Page, test } from "@playwright/test";

type Dice = readonly [number, number];

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(`console: ${message.text()}`);
	});
	return errors;
}

async function primeDice(page: Page, rolls: readonly Dice[]): Promise<void> {
	const values = rolls.flatMap(([first, second]) => [(first - 0.5) / 6, (second - 0.5) / 6]);
	await page.evaluate((sequence) => {
		let index = 0;
		Math.random = () => {
			const value = sequence[index % sequence.length] ?? 0.5;
			index += 1;
			return value;
		};
	}, values);
}

async function openGame(page: Page): Promise<string[]> {
	const errors = watchErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

function tokenAt(page: Page, space: number, player: number) {
	return page.locator(`[data-space-index="${space}"] [data-testid="token-p${player}"]`);
}

test("configures a custom 3-player match with Quick Start and Turn Limit", async ({ page }) => {
	const errors = await openGame(page);

	await page.getByTestId("setup-button").click();
	await expect(page.getByTestId("setup-dialog")).toBeVisible();

	await page.getByTestId("setup-count-3").click();
	await page.getByTestId("setup-name-0").fill("Astra");
	await page.getByTestId("setup-name-1").fill("Borealis");
	await page.getByTestId("setup-name-2").fill("Cinder");
	await page.getByTestId("setup-color-0-lime").click();
	await page.getByTestId("setup-icon-0-ufo").click();
	await page.locator("#modifier-quick-start").click();
	await page.locator("#modifier-turn-limit").click();

	await page.getByTestId("start-game-button").click();
	await expect(page.getByTestId("setup-dialog")).toBeHidden();

	await expect(page.getByTestId("active-player")).toContainText("Astra");
	await expect(page.getByTestId("roster-p0")).toContainText("Astra");
	await expect(page.getByTestId("roster-p1")).toContainText("Borealis");
	await expect(page.getByTestId("roster-p2")).toContainText("Cinder");
	await expect(page.locator('[data-testid^="token-p"]')).toHaveCount(3);
	await expect(tokenAt(page, 0, 0)).toHaveAttribute("data-color", "lime");
	await expect(tokenAt(page, 0, 0)).toHaveAttribute("data-icon", "ufo");

	// Quick Start deals two unclaimed properties to each of the three pilots.
	await expect(page.locator('[data-testid^="owner-"]')).toHaveCount(6);
	await expect(page.getByTestId("active-modifiers")).toContainText("Quick Start");
	await expect(page.getByTestId("active-modifiers")).toContainText("20-Round Limit");
	await expect(page.getByTestId("turn-counter")).toContainText("Round 1/20");

	expect(errors).toEqual([]);
});

test("draws a styled Cosmic Anomaly card and blocks the turn until acknowledged", async ({
	page,
}) => {
	const errors = await openGame(page);

	await primeDice(page, [[2, 2]]);
	await page.getByTestId("roll-button").click();

	await expect(page.getByTestId("card-dialog")).toBeVisible();
	await expect(page.getByTestId("card-deck")).toHaveText("Cosmic Anomaly");
	await expect(page.getByTestId("card-title")).not.toBeEmpty();
	await expect(page.getByTestId("card-outcome")).not.toBeEmpty();
	await expect(page.getByTestId("latest-log")).toContainText("drew");
	await expect(page.getByTestId("end-turn-button")).toBeDisabled();

	await page.getByTestId("dismiss-card-button").click();
	await expect(page.getByTestId("card-dialog")).toBeHidden();

	if (await page.getByTestId("purchase-dialog").isVisible()) {
		await page.getByTestId("pass-property-button").click();
		await expect(page.getByTestId("purchase-dialog")).toBeHidden();
	}
	if (await page.getByTestId("upgrade-dialog").isVisible()) {
		await page.getByTestId("finish-upgrade-button").click();
		await expect(page.getByTestId("upgrade-dialog")).toBeHidden();
	}

	await expect(page.getByTestId("end-turn-button")).toBeEnabled();

	expect(errors).toEqual([]);
});

test("shows a non-intrusive turn-handoff banner for the next pilot", async ({ page }) => {
	const errors = await openGame(page);

	await primeDice(page, [[3, 4]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();

	await page.getByTestId("end-turn-button").click();

	const banner = page.getByTestId("turn-banner");
	await expect(banner).toHaveClass(/turn-banner-visible/);
	await expect(banner).toHaveAttribute("data-player-id", "1");
	await expect(banner).toContainText("Orion");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "1");

	expect(errors).toEqual([]);
});
