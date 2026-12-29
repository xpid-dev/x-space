import { expect, type Page, test } from "@playwright/test";

type Scenario = "rent" | "escape" | "escape-final" | "turn-limit" | "repeat-card";

async function openGame(
	page: Page,
	params: { rolls?: number[]; cards?: string; scenario?: Scenario },
	configure?: (page: Page) => Promise<void>,
): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	const query = new URLSearchParams();
	if (params.rolls) query.set("rolls", params.rolls.join(","));
	if (params.cards) query.set("cards", params.cards);
	if (params.scenario) query.set("scenario", params.scenario);
	await page.goto(`/?${query.toString()}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	if (await page.getByTestId("resume-dialog").isVisible()) {
		await page.getByTestId("start-new-game").click();
		await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
	}
	if (configure) await configure(page);
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

async function observeCardDialogs(page: Page): Promise<void> {
	await page.evaluate(() => {
		const root = document.documentElement;
		const events: string[] = [];
		let previous = "";
		const record = () => {
			const dialog = document.querySelector<HTMLElement>('[data-testid="action-dialog"]');
			if (!dialog) return;
			const direction = dialog.hasAttribute("data-ending-style") ? "exit" : "enter";
			const event = `${dialog.dataset.phase}:${dialog.dataset.state}:${direction}`;
			if (event === previous) return;
			previous = event;
			events.push(event);
			root.dataset.cardDialogEvents = events.join("|");
		};
		const observer = new MutationObserver(record);
		observer.observe(document.body, {
			attributes: true,
			childList: true,
			subtree: true,
			attributeFilter: ["data-phase", "data-state", "data-ending-style", "data-starting-style"],
		});
		record();
	});
}

async function expectCardDialogExitBeforeEnter(page: Page): Promise<void> {
	await expect
		.poll(async () => {
			const events =
				(await page.locator("html").getAttribute("data-card-dialog-events"))?.split("|") ?? [];
			const exitIndex = events.indexOf("card:closed:exit");
			const enterIndex = events.lastIndexOf("card:open:enter");
			return exitIndex >= 0 && enterIndex > exitIndex;
		})
		.toBe(true);
}

test("custom crews reach the HUD, tokens, and hotseat handoff", async ({ page }) => {
	const errors = await openGame(page, { rolls: [1, 1] }, async (page) => {
		await page.getByTestId("player-count-3").click();
		await page.getByTestId("player-name-0").fill("  Nova  ");
		await page.getByTestId("player-name-1").fill("Lyra");
		await page.getByTestId("player-name-2").fill("Orbit");
		await page.getByTestId("player-color-0-violet").click();
		await page.getByTestId("player-icon-0-star").click();
		await page.getByTestId("player-color-1-rose").click();
		await page.getByTestId("player-icon-1-orbit").click();
	});
	await expect(page.getByTestId("game-hud")).toContainText("Nova’s turn");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-player-color", "violet");
	await expect(page.locator('.ship-token[data-player="0"] [data-ship-icon]')).toHaveAttribute(
		"data-ship-icon",
		"star",
	);
	await expect(page.getByTestId("turn-handoff")).toHaveAttribute("data-player", "0");
	await expect(page.getByTestId("turn-handoff")).toContainText("Nova");
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("pass-purchase").click();
	for (let index = 0; index < 4; index += 1) {
		if ((await page.getByTestId("game-hud").getAttribute("data-phase")) !== "auction") break;
		await page.getByTestId("auction-drop").click();
	}
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	await expect(page.getByTestId("game-hud")).toContainText("Lyra’s turn");
	await expect(page.getByTestId("turn-handoff")).toHaveAttribute("data-player", "1");
	await expect(page.getByTestId("turn-handoff")).toContainText("Lyra");
	expect(errors).toEqual([]);
});

test("Help round-trips from Setup and the board without changing the game", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	await page.goto("/");
	await page.getByTestId("player-name-0").fill("Draft Commander");
	await page.getByTestId("setup-help").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("player-name-0")).toHaveValue("Draft Commander");
	await expect(page.getByTestId("help-screen")).toContainText("Cosmic Anomaly");
	await expect(page.getByTestId("help-screen")).toContainText("Escape Thrusters");
	await expect(page.getByTestId("help-screen")).toContainText("final failed roll");
	await page.getByTestId("close-help").click();
	await expect(page.getByTestId("help-screen")).not.toBeVisible();
	await expect(page.getByTestId("player-name-0")).toHaveValue("Draft Commander");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await page.getByTestId("hud-help").click();
	await expect(page.getByTestId("help-screen")).toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	await page.getByTestId("close-help").click();
	await expect(page.getByTestId("help-screen")).not.toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	expect(errors).toEqual([]);
});

test("a drawn card applies once and closes its dialog", async ({ page }) => {
	const errors = await openGame(page, { rolls: [2, 2], cards: "solar-wind" });
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("card-dialog")).toHaveAttribute("data-card-id", "solar-wind");
	await expect(page.getByTestId("card-dialog")).toHaveAttribute("data-draw-id", "1");
	await page.getByTestId("resolve-card").click();
	await expect(page.getByTestId("card-dialog")).not.toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1575");
	await expect(page.getByTestId("activity-log")).toContainText("resolved solar-wind");
	expect(errors).toEqual([]);
});

test("repeated card instances exit before the next dialog enters", async ({ page }) => {
	const errors = await openGame(page, {
		scenario: "repeat-card",
		rolls: [1, 1, 1, 1],
		cards: "solar-wind,solar-wind",
	});
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("card-dialog")).toHaveAttribute("data-draw-id", "1");
	await observeCardDialogs(page);
	await page.getByTestId("resolve-card").click();
	await expect(page.getByTestId("card-dialog")).not.toBeVisible();
	await page.getByTestId("end-turn").click();
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("card-dialog")).toHaveAttribute("data-card-id", "solar-wind");
	await expect(page.getByTestId("card-dialog")).toHaveAttribute("data-draw-id", "2");
	await expectCardDialogExitBeforeEnter(page);
	await page.getByTestId("resolve-card").click();
	expect(errors).toEqual([]);
});

test("Escape Thrusters can be kept and then used without fuel", async ({ page }) => {
	const keptErrors = await openGame(page, { rolls: [5, 6], cards: "escape-thrusters" });
	await page.getByTestId("roll-dice").click();
	await page.getByTestId("keep-card").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.getByTestId("activity-log")).toContainText("kept escape-thrusters");
	expect(keptErrors).toEqual([]);

	const errors = await openGame(page, { scenario: "escape", rolls: [1, 2] });
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "black-hole-payment");
	await expect(page.getByTestId("use-thrusters")).toBeVisible();
	await page.getByTestId("use-thrusters").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "purchase");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1500");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-position", "17");
	await page.getByTestId("pass-purchase").click();
	await expect(page.getByTestId("activity-log")).toContainText("used Escape Thrusters");
	expect(errors).toEqual([]);
});

test("final failed trapped roll offers held Escape Thrusters", async ({ page }) => {
	const errors = await openGame(page, { scenario: "escape-final", rolls: [1, 2] });
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "black-hole-payment");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1500");
	await expect(page.getByTestId("use-thrusters")).toBeVisible();
	await expect(page.getByTestId("decline-fuel")).toHaveCount(0);
	await page.getByTestId("use-thrusters").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-position", "17");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1500");
	expect(errors).toEqual([]);
});

test("setup customization controls meet the 44px touch-target floor", async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto("/");
	const controls = page.locator(".color-choice, .icon-choice, [data-testid^='modifier-']");
	await expect(controls).not.toHaveCount(0);
	const undersized = await controls.evaluateAll((elements) =>
		elements
			.map((element) => {
				const rect = element.getBoundingClientRect();
				return {
					label: element.getAttribute("aria-label") ?? element.textContent,
					width: rect.width,
					height: rect.height,
				};
			})
			.filter((control) => control.width < 44 || control.height < 44),
	);
	expect(undersized).toEqual([]);

	const modifier = page.getByTestId("modifier-quick-start");
	const expectThumbInsideTrack = async () => {
		const rootBox = await modifier.boundingBox();
		const thumbBox = await modifier.locator("span").boundingBox();
		if (!rootBox || !thumbBox) throw new Error("Switch or thumb is not rendered");
		expect(thumbBox.x).toBeGreaterThanOrEqual(rootBox.x + 4);
		expect(thumbBox.x + thumbBox.width).toBeLessThanOrEqual(rootBox.x + 41);
	};
	await expectThumbInsideTrack();
	await modifier.click();
	await expect(modifier).toHaveAttribute("data-state", "checked");
	await expectThumbInsideTrack();
});

test("Quick Start deals two unique assets to each player without charging", async ({ page }) => {
	const errors = await openGame(page, {}, async (page) => {
		await page.getByTestId("modifier-quick-start").click();
	});
	const owned = await page.locator(".board-tile[data-owner]").evaluateAll((tiles) =>
		tiles.map((tile) => ({
			space: (tile as HTMLElement).dataset.space,
			owner: (tile as HTMLElement).dataset.owner,
			tier: (tile as HTMLElement).dataset.tier,
		})),
	);
	expect(owned).toHaveLength(4);
	expect(new Set(owned.map((tile) => tile.space)).size).toBe(4);
	expect(owned.every((tile) => tile.tier === "0")).toBe(true);
	expect(owned.filter((tile) => tile.owner === "0")).toHaveLength(2);
	expect(owned.filter((tile) => tile.owner === "1")).toHaveLength(2);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1500");
	expect(errors).toEqual([]);
});

test("Hostile Takeover transfers a planet at twice its base price", async ({ page }) => {
	const errors = await openGame(page, { scenario: "rent", rolls: [1, 1] }, async (page) => {
		await page.getByTestId("modifier-hostile-takeover").click();
	});
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("takeover-dialog")).toBeVisible();
	await expect(page.getByTestId("buy-takeover")).toContainText("120 CR");
	await page.getByTestId("buy-takeover").click();
	await expect(page.locator('.board-tile[data-space="2"]')).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1380");
	await expect(page.getByTestId("takeover-dialog")).not.toBeVisible();
	expect(errors).toEqual([]);
});

test("Turn Limit ends a completed twentieth round by net worth", async ({ page }) => {
	const errors = await openGame(page, { scenario: "turn-limit" }, async (page) => {
		await page.getByTestId("modifier-turn-limit").click();
	});
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("victory-dialog")).toContainText("Player 1 wins");
	await expect(page.getByTestId("victory-dialog")).toContainText("20 completed rounds");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "victory");
	expect(errors).toEqual([]);
});
