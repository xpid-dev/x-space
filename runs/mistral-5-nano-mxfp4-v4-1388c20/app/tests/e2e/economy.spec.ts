import { expect, type Page, test } from "@playwright/test";

type Scenario =
	| "rent"
	| "upgrade"
	| "starbase"
	| "liquidation"
	| "bankruptcy"
	| "upgrade-liquidation"
	| "upgrade-cancel"
	| "black-hole-final";

async function startScenario(
	page: Page,
	scenario?: Scenario,
	rolls: number[] = [1, 1],
	playerCount = 2,
): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	const params = new URLSearchParams({ rolls: rolls.join(",") });
	if (scenario) params.set("scenario", scenario);
	await page.goto(`/?${params.toString()}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	if (await page.getByTestId("resume-dialog").isVisible()) {
		await page.getByTestId("start-new-game").click();
		await expect(page.getByTestId("resume-dialog")).not.toBeVisible();
	}
	if (playerCount !== 2) await page.getByTestId(`player-count-${playerCount}`).click();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	return errors;
}

async function roll(page: Page): Promise<void> {
	await page.getByTestId("roll-dice").click();
}

async function expectDialogEventOrder(
	page: Page,
	exitEvent: string,
	enterEvent: string,
): Promise<void> {
	await expect
		.poll(async () => {
			const events =
				(await page.locator("html").getAttribute("data-dialog-events"))?.split("|") ?? [];
			const exitIndex = events.indexOf(exitEvent);
			const enterIndex = events.indexOf(enterEvent);
			return exitIndex >= 0 && enterIndex > exitIndex;
		})
		.toBe(true);
}

async function observeDialogTransitions(page: Page): Promise<void> {
	await page.evaluate(() => {
		const root = document.documentElement;
		const events: string[] = [];
		let previous = "";
		const record = () => {
			const dialog = document.querySelector<HTMLElement>('[data-testid="action-dialog"]');
			if (!dialog) return;
			const phase = dialog.dataset.phase ?? "unknown";
			const state = dialog.dataset.state ?? "unknown";
			const direction = dialog.hasAttribute("data-ending-style") ? "exit" : "enter";
			if (phase === "liquidation" && direction === "exit") {
				root.dataset.liquidationExitText = (dialog.textContent ?? "").replace(/\s+/g, " ").trim();
				root.dataset.liquidationExitControlsDisabled = String(
					Array.from(dialog.querySelectorAll<HTMLButtonElement>("button")).every(
						(button) => button.disabled,
					),
				);
			}
			const event = `${phase}:${state}:${direction}`;
			if (event === previous) return;
			previous = event;
			events.push(event);
			root.dataset.dialogEvents = events.join("|");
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

test("Buy transfers ownership and a later landing pays rent into the activity log", async ({
	page,
}) => {
	const errors = await startScenario(page, undefined, [1, 1, 1, 1]);
	await roll(page);
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("buy-property").click();
	await expect(page.locator('.board-tile[data-space="2"]')).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1440");
	await page.getByTestId("end-turn").click();
	await roll(page);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1496");
	await expect(page.getByTestId("activity-log")).toContainText("paid 4 CR to Player 1");
	expect(errors).toEqual([]);
});

test("Pass leaves an asset unowned and produces no debt", async ({ page }) => {
	const errors = await startScenario(page);
	await roll(page);
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await expect(page.getByTestId("action-dialog")).not.toHaveAttribute("data-starting-style");
	await expect
		.poll(() =>
			page.getByTestId("action-dialog").evaluate((element) => element.getAnimations().length),
		)
		.toBe(0);
	const passBox = await page.getByTestId("pass-purchase").boundingBox();
	const buyBox = await page.getByTestId("buy-property").boundingBox();
	if (!passBox || !buyBox) throw new Error("Purchase actions are not rendered");
	expect(passBox.height).toBeGreaterThanOrEqual(44);
	expect(buyBox.height).toBeGreaterThanOrEqual(44);
	await page.getByTestId("pass-purchase").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.locator('.board-tile[data-space="2"]')).not.toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1500");
	await expect(page.getByTestId("end-turn")).toBeVisible();
	expect(errors).toEqual([]);
});

test("Purchase dialog Escape passes and closes", async ({ page }) => {
	const errors = await startScenario(page);
	await roll(page);
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("purchase-dialog")).not.toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	expect(errors).toEqual([]);
});

test("Purchase dialog Escape is exactly once in reduced motion", async ({ page }) => {
	const errors = await startScenario(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await roll(page);
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("action-dialog")).toHaveAttribute("data-phase", "auction");
	for (const testId of ["auction-bid", "auction-quick-bid", "auction-drop"]) {
		await expect(page.getByTestId(testId)).toBeVisible();
		await expect(page.getByTestId(testId)).toBeEnabled();
	}
	const passCount = async () =>
		page.evaluate(() => {
			const raw = localStorage.getItem("space-monopoly.game");
			if (!raw) throw new Error("Missing saved game");
			const save = JSON.parse(raw) as { session?: { activity?: string[] } };
			return (save.session?.activity ?? []).filter((entry) => entry.includes("passed on")).length;
		});
	expect(await passCount()).toBe(1);
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("action-dialog")).toHaveAttribute("data-phase", "auction");
	expect(await passCount()).toBe(1);
	expect(errors).toEqual([]);
});

test("mandatory auction and trade composer dismissals stay explicit", async ({ page }) => {
	const errors = await startScenario(page);
	await roll(page);
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	for (let attempt = 0; attempt < 3; attempt += 1) await page.keyboard.press("Escape");
	await page.mouse.click(2, 2);
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await page.getByTestId("end-turn").click();
	await page.getByTestId("open-trade").click();
	await expect(page.getByTestId("trade-composer")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("trade-composer")).not.toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-roll");
	await page.getByTestId("open-trade").click();
	await page.mouse.click(2, 2);
	await expect(page.getByTestId("trade-composer")).not.toBeVisible();
	expect(errors).toEqual([]);
});

test("On-landing upgrades show Outpost and Starbase icons with canonical rent", async ({
	page,
}) => {
	const upgradeErrors = await startScenario(page, "upgrade");
	await roll(page);
	await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
	await page.getByTestId("build-upgrade").click();
	const planet = page.locator('.board-tile[data-space="2"]');
	await expect(planet).toHaveAttribute("data-tier", "1");
	await expect(planet.getByTestId("outpost-icon")).toHaveCount(1);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "1470");
	expect(upgradeErrors).toEqual([]);

	const starbaseErrors = await startScenario(page, "starbase");
	await roll(page);
	await expect(page.getByTestId("upgrade-dialog")).toContainText("Starbase");
	await page.getByTestId("build-upgrade").click();
	const starbasePlanet = page.locator('.board-tile[data-space="2"]');
	await expect(starbasePlanet).toHaveAttribute("data-tier", "4");
	await expect(starbasePlanet.getByTestId("starbase-icon")).toBeVisible();
	await expect(starbasePlanet.getByTestId("outpost-icon")).toHaveCount(0);
	await expect(starbasePlanet.locator(".tile-surface")).toHaveAttribute("title", /Rent 40 CR/);
	expect(starbaseErrors).toEqual([]);
});

test("Liquidation sells at 50%, mortgages, and pays rent without manual math", async ({ page }) => {
	const errors = await startScenario(page, "liquidation");
	await roll(page);
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await page.getByTestId("sell-5").click();
	await expect(page.locator('.board-tile[data-space="5"]')).toHaveAttribute("data-tier", "0");
	await page.getByTestId("mortgage-6").click();
	await expect(page.locator('.board-tile[data-space="6"]')).toHaveAttribute(
		"data-mortgaged",
		"true",
	);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "75");
	await expect(page.getByTestId("declare-bankruptcy")).toBeDisabled();
	await page.getByTestId("pay-debt").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "71");
	await expect(page.getByTestId("liquidation-dialog")).not.toBeVisible();
	expect(errors).toEqual([]);
});

test("Upgrade debt resumes the same build exactly once", async ({ page }) => {
	const errors = await startScenario(page, "upgrade-liquidation");
	await roll(page);
	await page.getByTestId("build-upgrade").click();
	await expect(page.getByTestId("liquidation-dialog")).toContainText("exactly once");
	await page.getByTestId("sell-1").click();
	await page.getByTestId("mortgage-5").click();
	await page.getByTestId("pay-debt").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.locator('.board-tile[data-space="2"]')).toHaveAttribute("data-tier", "1");
	await expect(page.locator('.board-tile[data-space="2"]').getByTestId("outpost-icon")).toHaveCount(
		1,
	);
	expect(errors).toEqual([]);
});

test("Upgrade liquidation can cancel without charging or declaring bankruptcy", async ({
	page,
}) => {
	const errors = await startScenario(page, "upgrade-cancel");
	await roll(page);
	await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
	await page.getByTestId("build-upgrade").click();
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await expect(page.getByTestId("declare-bankruptcy")).toBeDisabled();
	await page.getByTestId("cancel-upgrade").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-credits", "0");
	await expect(page.locator('.board-tile[data-space="2"]')).toHaveAttribute("data-tier", "1");
	await expect(page.getByTestId("liquidation-dialog")).not.toBeVisible();
	expect(errors).toEqual([]);
});

test("Bankruptcy eliminates the ship and opens a non-dismissable Victory modal", async ({
	page,
}) => {
	const errors = await startScenario(page, "bankruptcy");
	await roll(page);
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "victory");
	await expect(page.locator('.ship-token[data-player="0"]')).toHaveCount(0);
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expect(page.getByTestId("roll-dice")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Action dialogs exit and re-enter when an upgrade becomes liquidation", async ({ page }) => {
	const errors = await startScenario(page, "upgrade-liquidation");
	await roll(page);
	await expect(page.getByTestId("upgrade-dialog")).toBeVisible();
	await observeDialogTransitions(page);
	await page.getByTestId("build-upgrade").click();
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await expectDialogEventOrder(page, "upgrade:closed:exit", "liquidation:open:enter");
	expect(errors).toEqual([]);
});

test("Liquidation exits before Victory enters", async ({ page }) => {
	const errors = await startScenario(page, "bankruptcy");
	await roll(page);
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await observeDialogTransitions(page);
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await expectDialogEventOrder(page, "liquidation:closed:exit", "victory:open:enter");
	expect(errors).toEqual([]);
});

test("Exiting liquidation retains the debtor and assets after turn advancement", async ({
	page,
}) => {
	const errors = await startScenario(page, "bankruptcy", [1, 1], 3);
	await roll(page);
	await expect(page.getByTestId("liquidation-dialog")).toBeVisible();
	await observeDialogTransitions(page);
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	await expect(page.getByTestId("action-dialog")).not.toBeVisible();
	const exitText = await page.locator("html").getAttribute("data-liquidation-exit-text");
	if (!exitText) throw new Error("The liquidation exit was not observed");
	await expect(page.locator("html")).toHaveAttribute(
		"data-liquidation-exit-controls-disabled",
		"true",
	);
	expect(exitText).toContain("Player 1 owes");
	expect(exitText).toContain("Mars");
	expect(exitText).toContain("Phobos");
	expect(exitText).not.toContain("Player 2 owes");
	expect(errors).toEqual([]);
});

test("Eliminated players are skipped in the hotseat turn order", async ({ page }) => {
	const errors = await startScenario(page, "bankruptcy", [1, 1, 1, 1, 1, 1], 3);
	await roll(page);
	await page.getByTestId("declare-bankruptcy").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	await roll(page);
	await page.getByTestId("skip-upgrade").click();
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "2");
	await roll(page);
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	expect(errors).toEqual([]);
});

test("An unaffordable final fuel roll leaves End Turn pending", async ({ page }) => {
	const errors = await startScenario(page, "black-hole-final", [1, 2]);
	await roll(page);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "awaiting-end");
	await expect(page.getByTestId("game-hud")).toContainText("Fuel unavailable");
	await expect(page.getByTestId("game-hud")).toContainText("End turn when ready");
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	expect(errors).toEqual([]);
});

test("Dialog entry keeps one centered transform throughout the animation", async ({ page }) => {
	const errors = await startScenario(page);
	await roll(page);
	const dialog = page.getByTestId("action-dialog");
	await expect(dialog).toBeVisible();
	await expect
		.poll(() => dialog.evaluate((element) => element.getAnimations().length))
		.toBeGreaterThan(0);
	const center = await dialog.evaluate((element) => {
		const animation = element.getAnimations()[0];
		if (!animation) throw new Error("Dialog entry animation is missing");
		animation.pause();
		const timing = animation.effect?.getComputedTiming();
		animation.currentTime = typeof timing?.duration === "number" ? timing.duration / 2 : 0;
		const rect = element.getBoundingClientRect();
		return {
			x: rect.x + rect.width / 2,
			y: rect.y + rect.height / 2,
			viewportX: window.innerWidth / 2,
			viewportY: window.innerHeight / 2,
		};
	});
	expect(center.x).toBeCloseTo(center.viewportX, 0);
	expect(center.y).toBeCloseTo(center.viewportY, 0);
	expect(errors).toEqual([]);
});

test("Dialogs are instant under reduced motion and the log remains scrollable", async ({
	page,
}) => {
	const errors = await startScenario(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await roll(page);
	const dialog = page.getByTestId("action-dialog");
	await expect(dialog).toBeVisible();
	await expect(dialog).toHaveAttribute("data-reduced-motion", "true");
	expect(await dialog.evaluate((element) => element.getAnimations().length)).toBe(0);
	await expect(page.getByTestId("activity-log")).toBeVisible();
	await page.getByTestId("pass-purchase").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "auction");
	await expect(dialog).toHaveAttribute("data-phase", "auction");
	await expect(dialog).toHaveAttribute("data-reduced-motion", "true");
	await page.getByTestId("auction-drop").click();
	await expect(dialog).not.toBeVisible();
	expect(errors).toEqual([]);
});
