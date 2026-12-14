import { expect, type Page, test } from "@playwright/test";

const GRAPHICS_KEY = "space-monopoly:graphics:v1";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(page: Page, playerCount: 2 | 3 | 4 = 2) {
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`player-count-${playerCount}`).click();
	await page.getByTestId("start-game").click();
	const board = page.getByTestId("board");
	await expect(board).toBeVisible();
	await expect(board).toHaveAttribute("data-player-count", String(playerCount));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function setMode(page: Page, mode: "classic" | "enhanced") {
	await page.getByTestId(`graphics-mode-${mode}`).click();
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", mode);
	await expect(page.locator(".app-shell")).toHaveAttribute("data-graphics-mode", mode);
}

async function queueDice(page: Page, rolls: [number, number][]) {
	await page.evaluate((queued) => {
		window.__spaceTest?.queueDice(queued);
	}, rolls);
}

async function setPosition(page: Page, playerIndex: number, spaceIndex: number) {
	await page.evaluate(
		([player, space]) => {
			window.__spaceTest?.setPlayerPosition(player, space);
		},
		[playerIndex, spaceIndex] as const,
	);
}

async function setCredits(page: Page, playerIndex: number, credits: number) {
	await page.evaluate(
		([player, amount]) => {
			window.__spaceTest?.setPlayerCredits(player, amount);
		},
		[playerIndex, credits] as const,
	);
}

async function setRound(page: Page, round: number) {
	await page.evaluate((value) => {
		window.__spaceTest?.setRound(value);
	}, round);
}

async function rollAndSettle(page: Page) {
	const board = page.getByTestId("board");
	const before = Number(await board.getAttribute("data-settled-serial"));
	await page.getByTestId("roll-button").click();
	await expect(board).toHaveAttribute("data-settled-serial", String(before + 1));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function diagnostics(page: Page) {
	return page.evaluate(() => window.__spaceTest?.getGraphicsDiagnostics());
}

async function passDialogsAndEndTurn(page: Page) {
	const cardDialog = page.getByTestId("card-dialog");
	if (await cardDialog.isVisible().catch(() => false)) {
		await page.getByTestId("card-continue-button").click();
		await expect(cardDialog).toHaveCount(0);
	}
	const takeoverDialog = page.getByTestId("takeover-dialog");
	if (await takeoverDialog.isVisible().catch(() => false)) {
		await page.getByTestId("takeover-pass-button").click();
		await expect(takeoverDialog).toHaveCount(0);
	}
	const buyDialog = page.getByTestId("buy-dialog");
	if (await buyDialog.isVisible().catch(() => false)) {
		await page.getByTestId("pass-button").click();
		await expect(buyDialog).toHaveCount(0);
	}
	const upgradeDialog = page.getByTestId("upgrade-dialog");
	if (await upgradeDialog.isVisible().catch(() => false)) {
		await page.getByTestId("skip-upgrade-button").click();
		await expect(upgradeDialog).toHaveCount(0);
	}
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("end-turn-button")).toBeDisabled();
}

test("Graphics Mode persists across transitions and toggles mid-game without losing state", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await setMode(page, "enhanced");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), GRAPHICS_KEY)).toBe("enhanced");
	let snap = await diagnostics(page);
	expect(snap?.backdropMounted).toBe(true);
	expect(snap?.backdropPaused).toBe(false);
	expect(snap?.activeRafLoops).toBe(1);
	const firstFrame = snap?.backdropFrames ?? 0;
	await expect
		.poll(async () => (await diagnostics(page))?.backdropFrames ?? 0)
		.toBeGreaterThan(firstFrame);

	// Play a real turn and claim Mars, then hand off to Player 2.
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await page.getByTestId("buy-button").click();
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");
	await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,400");
	const serialBeforeToggle = await page.getByTestId("board").getAttribute("data-settled-serial");

	const assertStateIntact = async () => {
		await expect(page.getByTestId("active-player")).toHaveText("Player 2");
		await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,400");
		await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
		await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "5");
		await expect(page.getByTestId("board")).toHaveAttribute(
			"data-settled-serial",
			String(serialBeforeToggle),
		);
		await expect(page.getByTestId("mission-log")).toContainText("bought Mars for 100 CR");
		await expect(page.getByTestId("roll-button")).toBeEnabled();
	};

	// Toggle off mid-game: canvas and RAF loop unmount cleanly, state untouched.
	await setMode(page, "classic");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	expect(await page.evaluate((key) => localStorage.getItem(key), GRAPHICS_KEY)).toBe("classic");
	snap = await diagnostics(page);
	expect(snap?.backdropMounted).toBe(false);
	expect(snap?.activeRafLoops).toBe(0);
	await assertStateIntact();

	// Toggle back on: exactly one RAF loop returns, no duplicates.
	await setMode(page, "enhanced");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	snap = await diagnostics(page);
	expect(snap?.backdropMounted).toBe(true);
	expect(snap?.activeRafLoops).toBe(1);
	await assertStateIntact();

	// Preference survives reload on the Resume screen and into the resumed board.
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	snap = await diagnostics(page);
	expect(snap?.activeRafLoops).toBe(1);
	await page.getByTestId("resume-game-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await assertStateIntact();
	expect((await diagnostics(page))?.activeRafLoops).toBe(1);
	expect(errors).toEqual([]);
});

test("switching mode mid-move settles the ship, clears trails, and leaves no runaway loops", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);
	await setMode(page, "enhanced");

	// A wormhole roll lands on a corner, so no modal blocks the header toggle mid-flight.
	await queueDice(page, [[3, 4]]);
	await page.getByTestId("roll-button").click();
	const board = page.getByTestId("board");
	await expect(board).toHaveAttribute("data-animating", "true");
	await expect(page.locator(".ship-trail").first()).toBeVisible();

	// Switch to Classic while the enhanced animation is still travelling.
	await setMode(page, "classic");
	await expect(board).toHaveAttribute("data-settled", "true");
	await expect(board).toHaveAttribute("data-settled-serial", "1");
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "21");
	await expect(page.getByTestId("moving-token")).toHaveCount(0);
	await expect(page.locator(".ship-trail")).toHaveCount(0);
	await expect(page.locator("[data-graphics-fx]")).toHaveCount(0);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,500");
	const snap = await diagnostics(page);
	expect(snap?.activeRafLoops).toBe(0);
	expect(snap?.activeEffects).toBe(0);

	await setMode(page, "enhanced");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect((await diagnostics(page))?.activeRafLoops).toBe(1);
	expect(errors).toEqual([]);
});

test("Enhanced Visuals plays Wormhole Warp, Earth Flyby +200 CR, and Black Hole vortex effects", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);
	await setMode(page, "enhanced");

	// Wormhole Alpha -> Beta (7 -> 21): hyperspace burst + beam + trail.
	await queueDice(page, [[3, 4]]);
	const board = page.getByTestId("board");
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("fx-wormhole")).toBeVisible();
	await expect(page.getByTestId("moving-token")).toHaveClass(/ship-ghost--enhanced/);
	await expect(board).toHaveAttribute("data-settled", "true");
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "21");
	await expect(page.getByTestId("fx-wormhole")).toHaveCount(0, { timeout: 4000 });
	let snap = await diagnostics(page);
	expect(snap?.lastEffect).toBe("warp");
	expect(snap?.activeEffects).toBe(0);
	expect(snap?.activeRafLoops).toBe(1);

	// Earth flyby: Player 2 wraps from 26 past Earth, gets +200, and sees the badge.
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");
	await setPosition(page, 1, 26);
	await queueDice(page, [[1, 3]]);
	await page.getByTestId("roll-button").click();
	const badge = page.getByTestId("fx-earth-badge");
	await expect(badge).toBeVisible();
	await expect(badge).toContainText("+200 CR");
	await expect(badge).toContainText("EARTH FLYBY");
	await expect(board).toHaveAttribute("data-settled-serial", "2");
	await expect(board).toHaveAttribute("data-settled", "true");
	await expect(page.getByTestId("credits-p1")).toHaveText("1,700");
	await expect(badge).toHaveCount(0, { timeout: 4000 });
	snap = await diagnostics(page);
	expect(snap?.lastEffect).toBe("earth-flyby");
	expect(snap?.activeEffects).toBe(0);

	// Player 2 landed on Venus (buy prompt); decline and hand the turn back to Player 1.
	await passDialogsAndEndTurn(page);
	await expect(page.getByTestId("active-player")).toHaveText("Player 1");

	// Black Hole: entering Space 14 triggers the swirling vortex + persistent tile ring.
	await setPosition(page, 0, 10);
	await queueDice(page, [[1, 3]]);
	await page.getByTestId("roll-button").click();
	const vortex = page.getByTestId("fx-blackhole");
	await expect(vortex).toBeVisible();
	await expect(board).toHaveAttribute("data-settled-serial", "3");
	await expect(board).toHaveAttribute("data-settled", "true");
	await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "14");
	await expect(page.getByTestId("black-hole-vortex")).toBeVisible();
	await expect(vortex).toHaveCount(0, { timeout: 4000 });
	snap = await diagnostics(page);
	expect(snap?.lastEffect).toBe("black-hole");
	expect(snap?.activeEffects).toBe(0);
	expect(snap?.activeRafLoops).toBe(1);
	expect(errors).toEqual([]);
});

test("backdrop pauses on visibilitychange, resumes, and tears down cleanly across new games", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);
	await setMode(page, "enhanced");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	await expect.poll(async () => (await diagnostics(page))?.backdropFrames ?? 0).toBeGreaterThan(5);

	// Simulate the tab becoming hidden; frame loop stops and releases its RAF token.
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-paused", "true");
	let snap = await diagnostics(page);
	expect(snap?.backdropPaused).toBe(true);
	expect(snap?.activeRafLoops).toBe(0);
	const framesWhileHidden = snap?.backdropFrames ?? 0;
	const advancedWhileHidden = await page.evaluate(async () => {
		const before = window.__spaceTest?.getGraphicsDiagnostics().backdropFrames ?? 0;
		await new Promise((resolve) => setTimeout(resolve, 160));
		const after = window.__spaceTest?.getGraphicsDiagnostics().backdropFrames ?? 0;
		return after !== before;
	});
	expect(advancedWhileHidden).toBe(false);
	expect((await diagnostics(page))?.backdropFrames).toBe(framesWhileHidden);

	// Returning to the tab resumes exactly one loop.
	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-paused", "false");
	snap = await diagnostics(page);
	expect(snap?.backdropPaused).toBe(false);
	expect(snap?.activeRafLoops).toBe(1);
	await expect
		.poll(async () => (await diagnostics(page))?.backdropFrames ?? 0)
		.toBeGreaterThan(framesWhileHidden);

	// Toggling modes tears the backdrop down and back up with exactly one loop.
	await page.getByTestId("graphics-mode-classic").click();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	expect((await diagnostics(page))?.activeRafLoops).toBe(0);
	await page.getByTestId("graphics-mode-enhanced").click();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect((await diagnostics(page))?.activeRafLoops).toBe(1);

	// Reload on Resume, start a fresh turn-limit match, finish it, then start over.
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await page.getByTestId("start-new-game-button").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect((await diagnostics(page))?.activeRafLoops).toBe(1);
	await page.getByTestId("player-count-2").click();
	await page.getByTestId("modifier-turn-limit").click();
	await page.getByTestId("start-game").click();
	const board = page.getByTestId("board");
	await expect(board).toBeVisible();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	snap = await diagnostics(page);
	expect(snap?.activeRafLoops).toBe(1);
	expect(snap?.activeEffects).toBe(0);

	await setRound(page, 20);
	await setCredits(page, 0, 1000);
	await setCredits(page, 1, 1200);
	await queueDice(page, [[3, 4]]);
	await rollAndSettle(page);
	await page.getByTestId("end-turn-button").click();
	await queueDice(page, [[3, 4]]);
	await rollAndSettle(page);
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("victory-dialog")).toBeVisible();
	await page.getByTestId("new-game-button").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	snap = await diagnostics(page);
	expect(snap?.activeRafLoops).toBe(1);
	expect(snap?.activeEffects).toBe(0);
	await expect(page.locator("[data-graphics-fx]")).toHaveCount(1);

	await page.getByTestId("player-count-2").click();
	await page.getByTestId("start-game").click();
	await expect(board).toBeVisible();
	snap = await diagnostics(page);
	expect(snap?.activeRafLoops).toBe(1);
	expect(snap?.activeEffects).toBe(0);
	expect(errors).toEqual([]);
});

test.describe("reduced motion", () => {
	test.use({ reducedMotion: "reduce" });

	test("defaults to Classic HUD, blocks Enhanced, and suppresses all heavy effects", async ({
		page,
	}) => {
		const errors = await collectErrors(page);
		await page.goto("/");
		await expect(page.getByTestId("setup-screen")).toBeVisible();

		const toggle = page.getByTestId("graphics-toggle");
		await expect(toggle).toHaveAttribute("data-mode", "classic");
		await expect(toggle).toHaveAttribute("data-reduced-motion", "true");
		await expect(page.getByTestId("graphics-mode-classic")).toHaveAttribute("aria-pressed", "true");
		await expect(page.getByTestId("graphics-mode-enhanced")).toBeDisabled();
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		let snap = await diagnostics(page);
		expect(snap?.activeRafLoops).toBe(0);
		expect(snap?.backdropMounted).toBe(false);

		// Even a previously saved Enhanced preference is overridden by reduced motion.
		await page.evaluate((key) => localStorage.setItem(key, "enhanced"), GRAPHICS_KEY);
		await page.reload();
		await expect(page.getByTestId("setup-screen")).toBeVisible();
		await expect(toggle).toHaveAttribute("data-mode", "classic");
		await expect(toggle).toHaveAttribute("data-reduced-motion", "true");
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);

		await page.getByTestId("player-count-2").click();
		await page.getByTestId("start-game").click();
		const board = page.getByTestId("board");
		await expect(board).toBeVisible();
		await expect(board).toHaveAttribute("data-graphics-mode", "classic");
		await expect(board).toHaveAttribute("data-enhanced", "false");

		// Wormhole roll renders instantly with zero trails, bursts, or background loop.
		await queueDice(page, [[3, 4]]);
		await rollAndSettle(page);
		await expect(page.getByTestId("token-p0")).toHaveAttribute("data-space", "21");
		await expect(board).toHaveAttribute("data-last-motion", "instant");
		await expect(page.getByTestId("moving-token")).toHaveCount(0);
		await expect(page.locator(".ship-trail")).toHaveCount(0);
		await expect(page.locator("[data-graphics-fx]")).toHaveCount(0);
		snap = await diagnostics(page);
		expect(snap?.activeRafLoops).toBe(0);
		expect(snap?.lastEffect).toBeNull();
		expect(snap?.totalEffects).toBe(0);
		expect(errors).toEqual([]);
	});
});
