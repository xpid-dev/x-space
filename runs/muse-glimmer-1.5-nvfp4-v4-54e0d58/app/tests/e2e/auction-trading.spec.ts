import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startGame(
	page: Page,
	dice: string,
	names: string[],
	controllers: ("human" | "ai")[] = [],
) {
	await page.goto(`/?dice=${dice}&deck=no-shuffle`);
	await expect(page.getByTestId("start-match")).toBeVisible();
	if (names.length > 2) {
		await page
			.getByRole("button", { name: String(names.length), exact: true })
			.first()
			.click();
	}
	for (const [i, name] of names.entries()) {
		await page.getByTestId(`player-name-${i}`).fill(name);
	}
	for (const [i, controller] of controllers.entries()) {
		if (controller === "ai") await page.getByTestId(`controller-${i}-ai`).click();
	}
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

/** Ada rolls 1+1 (Venus) and buys; turn passes to Bo. */
async function adaBuysVenus(page: Page) {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("buy-property").click();
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "0");
}

async function proposeVenusForCredits(page: Page, credits: number) {
	await page.getByTestId("open-trade").click();
	await expect(page.getByTestId("trade-dialog")).toBeVisible();
	await page.getByTestId("trade-recipient-1").click();
	await page.getByTestId("trade-proposer-asset-2").click();
	for (let i = 0; i < credits / 10; i += 1) {
		await page.getByTestId("trade-recipient-credits-plus").click();
	}
	await page.getByTestId("propose-trade").click();
}

test("passing opens an Orbital Auction; the sole bidder wins at the opening bid", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1", ["Ada", "Bo"]);
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("pass-property").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-bid").click();
	await expect(page.getByTestId("auction-dialog")).toHaveCount(0);
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "1");
	await expect(page.getByTestId("activity-log")).toContainText("won the auction for Venus");
	expect(errors).toEqual([]);
});

test("every bidder dropping out leaves the space unowned", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1", ["Ada", "Bo", "Cy"]);
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-property").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-drop").click();
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("auction-dialog")).toHaveCount(0);
	await expect(page.getByTestId("tile-2")).not.toHaveAttribute("data-owner", /./);
	await expect(page.getByTestId("activity-log")).toContainText("ended unsold");
	expect(errors).toEqual([]);
});

test("Human to Human trade: recipient accepts and ownership moves atomically", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1", ["Ada", "Bo"]);
	await adaBuysVenus(page);
	await page.getByTestId("end-turn").click();
	await page.getByTestId("end-turn").click(); // Bo skips; Ada again
	await proposeVenusForCredits(page, 60);
	await expect(page.getByTestId("accept-trade")).toBeVisible();
	await page.getByTestId("accept-trade").click();
	await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "1");
	await expect(page.getByTestId("activity-log")).toContainText("Trade accepted");
	expect(errors).toEqual([]);
});

test("Human to Human trade: recipient declines and nothing moves", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1", ["Ada", "Bo"]);
	await adaBuysVenus(page);
	await page.getByTestId("end-turn").click();
	await page.getByTestId("end-turn").click();
	await proposeVenusForCredits(page, 60);
	await expect(page.getByTestId("decline-trade")).toBeVisible();
	await page.getByTestId("decline-trade").click();
	await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("activity-log")).toContainText("declined");
	expect(errors).toEqual([]);
});

test("Human to AI trade: a fair offer is accepted immediately", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1,1,1", ["Ada", "Bo"], ["human", "ai"]);
	await adaBuysVenus(page);
	await page.getByTestId("end-turn").click();
	// The AI pilot takes its turn, then play returns to Ada.
	await expect(page.getByTestId("turn-banner")).toContainText("Ada", { timeout: 10_000 });
	await proposeVenusForCredits(page, 60);
	await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "1");
	await expect(page.getByTestId("activity-log")).toContainText("Trade accepted");
	expect(errors).toEqual([]);
});

test("Human to AI trade: a lopsided offer is declined without stalling", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1,1,1", ["Ada", "Bo"], ["human", "ai"]);
	await adaBuysVenus(page);
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("turn-banner")).toContainText("Ada", { timeout: 10_000 });
	await proposeVenusForCredits(page, 200);
	await expect(page.getByTestId("trade-dialog")).toHaveCount(0);
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("activity-log")).toContainText("declined");
	expect(errors).toEqual([]);
});

test("reload mid-auction restores the auction dialog", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1", ["Ada", "Bo"]);
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-property").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-bid").click();
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "1");
	expect(errors).toEqual([]);
});

test("reload mid-trade restores the pending offer for the recipient", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1", ["Ada", "Bo"]);
	await adaBuysVenus(page);
	await page.getByTestId("end-turn").click();
	await page.getByTestId("end-turn").click();
	await proposeVenusForCredits(page, 60);
	await expect(page.getByTestId("accept-trade")).toBeVisible();
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("trade-dialog")).toBeVisible();
	await expect(page.getByTestId("accept-trade")).toBeVisible();
	await page.getByTestId("accept-trade").click();
	await expect(page.getByTestId("tile-2")).toHaveAttribute("data-owner", "1");
	expect(errors).toEqual([]);
});
