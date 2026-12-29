import { expect, type Page, test } from "@playwright/test";

const SAVE_KEY = "space-monopoly.game";
const SAVE_BACKUP_KEY = "space-monopoly.game.backup";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(
	page: Page,
	playerCount = 2,
	aiRecipient = false,
	query = "rolls=1,1,2,2",
	quickStart = false,
): Promise<string[]> {
	const errors = watchErrors(page);
	await page.goto(`/?${query}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	if (playerCount !== 2) await page.getByTestId(`player-count-${playerCount}`).click();
	if (quickStart) await page.getByTestId("modifier-quick-start").click();
	if (aiRecipient) await page.getByTestId("player-controller-1").selectOption("ai");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	if (aiRecipient) await page.getByTestId("ai-speed").selectOption("fast");
	return errors;
}

async function resume(page: Page): Promise<void> {
	await expect(page.getByTestId("resume-dialog")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
}

async function savedState(page: Page) {
	return page.evaluate((key) => {
		const raw = localStorage.getItem(key);
		if (!raw) throw new Error("Missing saved game");
		return JSON.parse(raw).state;
	}, SAVE_KEY);
}

async function openTrade(page: Page): Promise<void> {
	await page.getByTestId("open-trade").click();
	await expect(page.getByTestId("trade-composer")).toBeVisible();
}

async function offerCredits(page: Page, proposer: number, recipient: number): Promise<void> {
	if (proposer > 0) await page.getByTestId("trade-proposer-credits").fill(String(proposer));
	if (recipient > 0) await page.getByTestId("trade-recipient-credits").fill(String(recipient));
	await page.getByTestId("propose-trade").click();
}

test("an Orbital Auction transfers ownership and charges the winner", async ({ page }) => {
	const errors = await startGame(page);
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-purchase").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-quick-bid").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.locator('.board-tile[data-space="2"]')).toHaveAttribute("data-owner", "1");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1490");
	expect(errors).toEqual([]);
});

test("a Human recipient can accept a direct credit trade", async ({ page }) => {
	const errors = await startGame(page);
	await openTrade(page);
	await offerCredits(page, 100, 0);
	await expect(page.getByTestId("trade-review")).toBeVisible();
	await page.getByTestId("accept-trade").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	const state = await savedState(page);
	expect(state.players[0].credits).toBe(1400);
	expect(state.players[1].credits).toBe(1600);
	expect(errors).toEqual([]);
});

test("a Human recipient can reject a direct credit trade", async ({ page }) => {
	const errors = await startGame(page);
	await openTrade(page);
	await offerCredits(page, 100, 0);
	await page.getByTestId("decline-trade").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	const state = await savedState(page);
	expect(state.players[0].credits).toBe(1500);
	expect(state.players[1].credits).toBe(1500);
	expect(errors).toEqual([]);
});

test("an AI Pilot accepts a beneficial Human offer", async ({ page }) => {
	const errors = await startGame(page, 2, true);
	await openTrade(page);
	await offerCredits(page, 100, 0);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	const state = await savedState(page);
	expect(state.players[0].credits).toBe(1400);
	expect(state.players[1].credits).toBe(1600);
	expect(errors).toEqual([]);
});

test("an AI Pilot declines a value-reducing Human offer", async ({ page }) => {
	const errors = await startGame(page, 2, true);
	await openTrade(page);
	await offerCredits(page, 0, 100);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	const state = await savedState(page);
	expect(state.players[0].credits).toBe(1500);
	expect(state.players[1].credits).toBe(1500);
	expect(errors).toEqual([]);
});

test("a custom auction bid resets for the next bidder", async ({ page }) => {
	const errors = await startGame(page, 3);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-purchase").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-amount").fill("20");
	await page.getByTestId("auction-bid").click();
	await expect(page.getByTestId("auction-amount")).toHaveValue("30");
	await expect(page.getByTestId("auction-amount")).toHaveAttribute("min", "30");
	await page.getByTestId("auction-quick-bid").click();
	await expect(page.getByTestId("auction-amount")).toHaveValue("40");
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	expect(errors).toEqual([]);
});

test("an invalid trade offer can be corrected without locking gameplay", async ({ page }) => {
	const errors = await startGame(page);
	await openTrade(page);
	await page.getByTestId("trade-proposer-credits").fill("9999");
	await page.getByTestId("propose-trade").click();
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	await expect(page.getByTestId("open-trade")).toBeEnabled();
	await expect(page.locator(".hud-error")).toContainText("exceeds the giver's resources");
	await openTrade(page);
	await page.getByTestId("trade-proposer-credits").fill("100");
	await page.getByTestId("propose-trade").click();
	await expect(page.getByTestId("trade-review")).toBeVisible();
	await page.getByTestId("accept-trade").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	expect(errors).toEqual([]);
});

test("Hyperjump to an unaffordable unclaimed Planet opens an auction", async ({ page }) => {
	const errors = await startGame(page, 2, false, "rolls=2,2&cards=hyperjump");
	await openTrade(page);
	await page.getByTestId("trade-proposer-credits").fill("1500");
	await page.getByTestId("propose-trade").click();
	await expect(page.getByTestId("trade-review")).toBeVisible();
	await page.getByTestId("accept-trade").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("card-dialog")).toHaveAttribute("data-card-id", "hyperjump");
	await page.getByTestId("resolve-card").click();
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await expect(page.getByTestId("card-dialog")).toHaveCount(0);
	const state = await savedState(page);
	expect(state.phase).toMatchObject({ status: "auction", spaceIndex: 27 });
	expect(state.players[0]).toMatchObject({ position: 27, credits: 0 });
	expect(errors).toEqual([]);
});

test("reload preserves an active auction bidder and highest bid", async ({ page }) => {
	const errors = await startGame(page, 3);
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-purchase").click();
	await page.getByTestId("auction-quick-bid").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	await page.reload();
	await resume(page);
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	const state = await savedState(page);
	expect(state.phase).toMatchObject({ status: "auction", bidderId: 1, highestBid: 10, actorId: 2 });
	expect(errors).toEqual([]);
});

test("reload preserves a pending trade and allows review completion", async ({ page }) => {
	const errors = await startGame(page);
	await openTrade(page);
	await offerCredits(page, 100, 0);
	await expect(page.getByTestId("trade-review")).toBeVisible();
	await page.reload();
	await resume(page);
	await expect(page.getByTestId("trade-review")).toBeVisible();
	expect((await savedState(page)).phase).toMatchObject({ status: "trade" });
	await page.getByTestId("accept-trade").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	expect(errors).toEqual([]);
});

test("changing trade recipients clears the previous recipient's assets", async ({ page }) => {
	const errors = await startGame(page, 3, false, "rolls=1,1", true);
	await openTrade(page);
	await page.getByTestId("trade-recipient").selectOption("1");
	const asset = page.locator('[data-testid^="trade-asset-recipient-"]').first();
	await expect(asset).toBeVisible();
	await asset.check();
	await page.getByTestId("trade-recipient").selectOption("2");
	await page.getByTestId("trade-proposer-credits").fill("1");
	await page.getByTestId("propose-trade").click();
	await expect(page.getByTestId("trade-review")).toBeVisible();
	expect(errors).toEqual([]);
});

test("the trade composer defaults to a solvent recipient", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?rolls=1,1,2,2");
	await page.getByTestId("player-count-3").click();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await page.evaluate(
		({ key, backupKey }) => {
			const envelope = JSON.parse(localStorage.getItem(key) ?? "{}");
			envelope.state.players[1].bankrupt = true;
			envelope.state.players[1].credits = 0;
			const raw = JSON.stringify(envelope);
			localStorage.setItem(key, raw);
			localStorage.setItem(backupKey, raw);
		},
		{ key: SAVE_KEY, backupKey: SAVE_BACKUP_KEY },
	);
	await page.reload();
	await resume(page);
	await openTrade(page);
	await expect(page.getByTestId("trade-recipient")).toHaveValue("2");
	await expect(page.getByTestId("trade-recipient").locator('option[value="1"]')).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("auction and trade controls meet touch and reduced-motion requirements", async ({ page }) => {
	const errors = await startGame(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-purchase").click();
	const dialog = page.getByTestId("action-dialog");
	await expect(dialog).toHaveAttribute("data-reduced-motion", "true");
	expect(await dialog.evaluate((element) => element.getAnimations().length)).toBe(0);
	for (const testId of ["auction-drop", "auction-quick-bid", "auction-bid", "auction-amount"]) {
		const box = await page.getByTestId(testId).boundingBox();
		if (!box) throw new Error(`Missing auction control: ${testId}`);
		expect(box.height).toBeGreaterThanOrEqual(44);
	}
	await page.getByTestId("auction-drop").click();
	await page.getByTestId("end-turn").click();
	await openTrade(page);
	for (const testId of [
		"trade-recipient",
		"trade-proposer-credits",
		"trade-recipient-credits",
		"cancel-trade",
		"propose-trade",
	]) {
		const box = await page.getByTestId(testId).boundingBox();
		if (!box) throw new Error(`Missing trade control: ${testId}`);
		expect(box.height).toBeGreaterThanOrEqual(44);
	}
	expect(errors).toEqual([]);
});
