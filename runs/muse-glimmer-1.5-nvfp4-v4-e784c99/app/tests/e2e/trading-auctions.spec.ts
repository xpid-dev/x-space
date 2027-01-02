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

function playerCredits(state: Record<string, unknown> | null, index: number): number {
	const players = state?.players as { credits: number }[] | undefined;
	return players?.[index]?.credits ?? -1;
}

async function savedState(page: Page): Promise<Record<string, unknown> | null> {
	return page.evaluate(() => {
		const raw = window.localStorage.getItem("x-space:save:v1");
		return raw ? (JSON.parse(raw) as { state: Record<string, unknown> }).state : null;
	});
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

test("passing opens an Orbital Auction and the last bidder standing wins", async ({ page }) => {
	const errors = await startGame(page, "1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("pass-property").click();
	await expect(page.getByTestId("auction-quick-bid")).toBeVisible();
	// p1 bids first (10), then p0 outbids (20), then p1 drops: p0 wins at 20.
	await page.getByTestId("auction-quick-bid").click();
	await page.getByTestId("auction-quick-bid").click();
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("auction-quick-bid")).toBeHidden();
	const state = await savedState(page);
	expect(state?.phase).toBe("awaitingEndTurn");
	expect((state?.ownership as Record<string, unknown>)?.["2"]).toMatchObject({ ownerId: "p0" });
	const players = state?.players as { credits: number }[];
	expect(players[0]?.credits).toBe(1480);
	expect(players[1]?.credits).toBe(1500);
	expect(errors).toEqual([]);
});

test("all-drop auction leaves the space unowned", async ({ page }) => {
	const errors = await startGame(page, "1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("pass-property").click();
	// The first drop leaves a sole participant, which ends the auction unowned.
	await page.getByTestId("auction-drop").click();
	await expect(page.getByRole("button", { name: "END TURN" })).toBeVisible();
	const state = await savedState(page);
	expect(state?.ownership).toEqual({});
	expect(errors).toEqual([]);
});

test("Human-to-Human trade accept transfers credits atomically", async ({ page }) => {
	const errors = await startGame(page, "1,1,1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click(); // p0 buys Venus
	await settle(page);
	await page.getByTestId("buy-property").click();
	await page.getByRole("button", { name: "END TURN" }).click();
	await page.getByRole("button", { name: "ROLL DICE" }).click(); // p1 pays 40 rent
	await settle(page);
	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-recipient-p0").click();
	await page.getByTestId("trade-credits-proposer").fill("100");
	await page.getByTestId("trade-propose").click();
	await page.getByTestId("trade-accept").click();
	const state = await savedState(page);
	expect(state?.pendingTrade).toBeNull();
	const players = state?.players as { credits: number }[];
	expect(players[0]?.credits).toBe(1560);
	expect(players[1]?.credits).toBe(1360);
	expect(errors).toEqual([]);
});

test("Human-to-Human trade decline changes nothing", async ({ page }) => {
	const errors = await startGame(page, "1,1,1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("buy-property").click();
	await page.getByRole("button", { name: "END TURN" }).click();
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-recipient-p0").click();
	await page.getByTestId("trade-credits-proposer").fill("100");
	await page.getByTestId("trade-propose").click();
	await page.getByTestId("trade-decline").click();
	const state = await savedState(page);
	expect(state?.pendingTrade).toBeNull();
	const players = state?.players as { credits: number }[];
	expect(players[0]?.credits).toBe(1460);
	expect(players[1]?.credits).toBe(1460);
	expect(errors).toEqual([]);
});

test("Human-to-AI trade: lopsided offer is declined, fair offer accepted", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/?dice=1,1,1,1");
	await page.getByTestId("seat-controller-1").click();
	await expect(page.getByTestId("seat-profile-1-conservative")).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await settle(page);
	await page.getByRole("button", { name: "ROLL DICE" }).click(); // p0 buys Venus
	await settle(page);
	await page.getByTestId("buy-property").click();
	await page.getByRole("button", { name: "END TURN" }).click();
	// AI (p1) rolls 1,1 and pays 40 rent automatically.
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible({ timeout: 10000 });
	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-recipient-p1").click();
	await page.getByTestId("trade-credits-proposer").fill("10");
	await page.getByTestId("trade-credits-recipient").fill("100");
	await page.getByTestId("trade-propose").click();
	// Conservative AI declines; credits stay at the post-rent values.
	await expect
		.poll(async () => playerCredits(await savedState(page), 0), {
			timeout: 5000,
		})
		.toBe(1460);
	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-recipient-p1").click();
	await page.getByTestId("trade-credits-proposer").fill("100");
	await page.getByTestId("trade-propose").click();
	await expect
		.poll(async () => playerCredits(await savedState(page), 0), {
			timeout: 5000,
		})
		.toBe(1360);
	const state = await savedState(page);
	expect(playerCredits(state, 1)).toBe(1560);
	expect(errors).toEqual([]);
});

test("mid-auction reload restores the auction dialog", async ({ page }) => {
	const errors = await startGame(page, "1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("pass-property").click();
	await expect(page.getByTestId("auction-quick-bid")).toBeVisible();
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("auction-quick-bid")).toBeVisible();
	const state = await savedState(page);
	expect(state?.phase).toBe("awaitingAuction");
	expect(errors).toEqual([]);
});

test("mid-trade reload restores the pending offer for the recipient", async ({ page }) => {
	const errors = await startGame(page, "1,1,1,1");
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("buy-property").click();
	await page.getByRole("button", { name: "END TURN" }).click();
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await settle(page);
	await page.getByTestId("trade-button").click();
	await page.getByTestId("trade-recipient-p0").click();
	await page.getByTestId("trade-credits-proposer").fill("100");
	await page.getByTestId("trade-propose").click();
	await expect(page.getByTestId("trade-accept")).toBeVisible();
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("trade-accept")).toBeVisible();
	await page.getByTestId("trade-accept").click();
	const state = await savedState(page);
	expect(playerCredits(state, 0)).toBe(1560);
	expect(errors).toEqual([]);
});

test("Help documents auctions and trading with no stale no-trading copy", async ({ page }) => {
	const errors = await trackErrors(page);
	await page.goto("/");
	await page.getByTestId("setup-help").click();
	await expect(page.getByText("Orbital Auctions & Trading")).toBeVisible();
	await expect(page.locator("body")).toContainText("Orbital Auction");
	await expect(page.locator("body")).toContainText("Direct Trading");
	await expect(page.locator("body")).not.toContainText("No Trading");
	expect(errors).toEqual([]);
});
