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

async function dismissCard(page: Page): Promise<void> {
	await expect(page.getByTestId("acknowledge-card")).toBeVisible();
	await page.getByTestId("acknowledge-card").click();
	await settle(page);
}

test("landing on Cosmic Anomaly shows a flippable card dialog that can be acknowledged", async ({
	page,
}) => {
	const errors = await startGame(page, "2,2");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await expect(page.getByTestId("card-flip")).toBeVisible();
	await expect(page.getByRole("heading", { name: "COSMIC ANOMALY" })).toBeVisible();
	await expect(page.getByTestId("dispatch-log")).toContainText("drew");
	await dismissCard(page);
	await expect(page.getByRole("button", { name: "END TURN" })).toBeVisible();
	expect(errors).toEqual([]);
});

test("landing on Subspace Transmission shows its deck dialog", async ({ page }) => {
	const errors = await startGame(page, "5,6");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await expect(page.getByRole("heading", { name: "SUBSPACE TRANSMISSION" })).toBeVisible();
	await dismissCard(page);
	expect(errors).toEqual([]);
});

test("hostile takeover prompts, accepts at 2x price and transfers ownership", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/?dice=1,1,1,1");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByTestId("modifier-hostile-takeover").click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await settle(page);

	// p0 buys Venus.
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("buy-property").click();
	await settle(page);
	await expect(page.locator('[data-index="2"]')).toHaveAttribute("data-owner", "p0");

	// p1 lands on Venus and is offered the takeover.
	await page.getByRole("button", { name: "END TURN" }).click();
	await settle(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await expect(page.getByText("HOSTILE TAKEOVER")).toBeVisible();
	await page.getByTestId("accept-takeover").click();
	await settle(page);
	await expect(page.locator('[data-index="2"]')).toHaveAttribute("data-owner", "p1");
	await expect(page.locator('[data-standings-player="p1"]')).toContainText("1,340 CR");
	expect(errors).toEqual([]);
});

test("turn handoff banner appears after ending a turn", async ({ page }) => {
	const errors = await startGame(page, "1,2");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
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
	await page.getByRole("button", { name: "END TURN" }).click();
	await settle(page);
	await expect(page.getByTestId("turn-handoff")).toBeVisible();
	await expect(page.getByTestId("turn-handoff")).toContainText("YOUR TURN");
	await page.getByTestId("handoff-dismiss").click();
	await expect(page.getByTestId("turn-handoff")).toBeHidden();
	expect(errors).toEqual([]);
});
