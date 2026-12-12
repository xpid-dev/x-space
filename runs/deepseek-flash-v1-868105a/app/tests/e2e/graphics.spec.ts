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

async function readSave(page: Page): Promise<string | null> {
	return page.evaluate(() => window.localStorage.getItem("x-space.save"));
}

function tokenAt(page: Page, space: number, player: number) {
	return page.locator(`[data-space-index="${space}"] [data-testid="token-p${player}"]`);
}

async function dismissPurchase(page: Page): Promise<void> {
	if (await page.getByTestId("purchase-dialog").isVisible()) {
		await page.getByTestId("pass-property-button").click();
		await expect(page.getByTestId("purchase-dialog")).toBeHidden();
	}
}

async function settlePrompt(page: Page): Promise<void> {
	for (let attempt = 0; attempt < 6; attempt += 1) {
		await expect
			.poll(
				async () => {
					if (await page.getByTestId("card-dialog").isVisible()) return "card";
					if (await page.getByTestId("purchase-dialog").isVisible()) return "purchase";
					if (await page.getByTestId("upgrade-dialog").isVisible()) return "upgrade";
					if (await page.getByTestId("end-turn-button").isEnabled()) return "end";
					return "pending";
				},
				{ timeout: 5_000, message: "the animated turn should settle into a prompt or end" },
			)
			.not.toBe("pending");

		if (await page.getByTestId("card-dialog").isVisible()) {
			await page.getByTestId("dismiss-card-button").click();
			await expect(page.getByTestId("card-dialog")).toBeHidden();
			continue;
		}
		if (await page.getByTestId("purchase-dialog").isVisible()) {
			await page.getByTestId("pass-property-button").click();
			await expect(page.getByTestId("purchase-dialog")).toBeHidden();
			continue;
		}
		if (await page.getByTestId("upgrade-dialog").isVisible()) {
			await page.getByTestId("finish-upgrade-button").click();
			await expect(page.getByTestId("upgrade-dialog")).toBeHidden();
			continue;
		}
		return;
	}
}

async function advanceTurn(page: Page): Promise<void> {
	await settlePrompt(page);
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("roll-button")).toBeEnabled();
}

test("defaults to enhanced on capable hardware and persists the mode mid-game", async ({
	page,
}) => {
	const errors = await openGame(page);

	const pageRoot = page.getByTestId("game-page");
	const toggle = page.getByTestId("graphics-toggle");
	await expect(toggle).toHaveAttribute("data-capable", "true");
	await expect(toggle).toHaveAttribute("data-mode", "enhanced");
	await expect(pageRoot).toHaveAttribute("data-graphics-mode", "enhanced");
	await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-running", "true");

	// Move once and buy Venus so the mid-game snapshot is meaningful.
	await primeDice(page, [[1, 1]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("buy-property-button").click();
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("roll-button")).toBeEnabled();

	const beforeToggle = await page.getByTestId("active-player").evaluate((element) => ({
		playerId: element.getAttribute("data-player-id"),
		position: element.getAttribute("data-position"),
		credits: element.getAttribute("data-credits"),
	}));
	const saveBefore = await readSave(page);

	await page.getByTestId("graphics-mode-classic").click();
	await expect(toggle).toHaveAttribute("data-mode", "classic");
	await expect(pageRoot).toHaveAttribute("data-graphics-mode", "classic");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	expect(await readSave(page)).toBe(saveBefore);
	expect(
		await page.getByTestId("active-player").evaluate((element) => ({
			playerId: element.getAttribute("data-player-id"),
			position: element.getAttribute("data-position"),
			credits: element.getAttribute("data-credits"),
		})),
	).toEqual(beforeToggle);
	expect(await page.evaluate(() => window.localStorage.getItem("x-space.graphics.mode"))).toBe(
		"classic",
	);

	await page.getByTestId("graphics-mode-enhanced").click();
	await expect(toggle).toHaveAttribute("data-mode", "enhanced");
	await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-running", "true");
	expect(await readSave(page)).toBe(saveBefore);
	expect(
		await page.getByTestId("active-player").evaluate((element) => ({
			playerId: element.getAttribute("data-player-id"),
			position: element.getAttribute("data-position"),
			credits: element.getAttribute("data-credits"),
		})),
	).toEqual(beforeToggle);
	expect(await page.evaluate(() => window.localStorage.getItem("x-space.graphics.mode"))).toBe(
		"enhanced",
	);

	// The visual preference and the match both survive a reload independently.
	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible();
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");
	await page.getByTestId("resume-game-button").click();
	await expect(page.getByTestId("resume-dialog")).toBeHidden();
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "1");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "0");
	await expect(page.getByTestId("owner-2")).toContainText("P1");
	await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-running", "true");

	expect(errors).toEqual([]);
});

test("reduced motion forces the classic HUD and strips heavy animations", async ({ page }) => {
	const errors = watchErrors(page);
	await page.addInitScript(() => {
		window.localStorage.setItem("x-space.graphics.mode", "enhanced");
	});
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await expect(page.getByTestId("board")).toBeVisible();

	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "classic");
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-reduced-motion", "true");
	await expect(page.getByTestId("graphics-mode-enhanced")).toBeDisabled();
	await expect(page.getByTestId("graphics-reduced-note")).toBeVisible();
	await expect(page.getByTestId("game-page")).toHaveAttribute("data-graphics-mode", "classic");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);

	await primeDice(page, [[1, 2]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "3");
	await expect(tokenAt(page, 3, 0)).toBeVisible();
	await expect(page.locator('[data-testid^="travel-ship-"]')).toHaveCount(0);

	// The preference is restored if the OS reduce-motion setting is lifted.
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");
	await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-running", "true");

	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "classic");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await expect(page.getByTestId("graphics-mode-enhanced")).toBeDisabled();

	await dismissPurchase(page);
	expect(errors).toEqual([]);
});

test("falls back to classic on low-core hardware", async ({ page }) => {
	const errors = watchErrors(page);
	await page.addInitScript(() => {
		Object.defineProperty(navigator, "hardwareConcurrency", {
			configurable: true,
			get: () => 2,
		});
	});
	await page.goto("/");
	await expect(page.getByTestId("board")).toBeVisible();

	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-capable", "false");
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "classic");
	await expect(page.getByTestId("graphics-mode-enhanced")).toBeDisabled();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await expect(page.getByTestId("game-page")).toHaveAttribute("data-graphics-mode", "classic");

	expect(errors).toEqual([]);
});

test("pauses the canvas when hidden and cancels every frame loop on mode switch", async ({
	page,
}) => {
	await page.addInitScript(() => {
		const requestFrame = window.requestAnimationFrame.bind(window);
		const cancelFrame = window.cancelAnimationFrame.bind(window);
		const pending = new Set<number>();
		window.requestAnimationFrame = (callback: FrameRequestCallback) => {
			const id = requestFrame((time) => {
				pending.delete(id);
				callback(time);
			});
			pending.add(id);
			return id;
		};
		window.cancelAnimationFrame = (id: number) => {
			pending.delete(id);
			cancelFrame(id);
		};
		Object.defineProperty(window, "__pendingFrames", {
			configurable: true,
			get: () => pending.size,
		});
	});

	const errors = await openGame(page);
	const backdrop = page.getByTestId("space-backdrop");
	await expect(backdrop).toHaveAttribute("data-running", "true");
	await expect
		.poll(() =>
			page.evaluate(() => (window as unknown as { __pendingFrames: number }).__pendingFrames),
		)
		.toBeGreaterThan(0);

	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(backdrop).toHaveAttribute("data-running", "false");
	await expect
		.poll(() =>
			page.evaluate(() => (window as unknown as { __pendingFrames: number }).__pendingFrames),
		)
		.toBe(0);

	await page.evaluate(() => {
		Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
		document.dispatchEvent(new Event("visibilitychange"));
	});
	await expect(backdrop).toHaveAttribute("data-running", "true");
	await expect
		.poll(() =>
			page.evaluate(() => (window as unknown as { __pendingFrames: number }).__pendingFrames),
		)
		.toBeGreaterThan(0);

	for (let cycle = 0; cycle < 3; cycle += 1) {
		await page.getByTestId("graphics-mode-classic").click();
		await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
		await expect
			.poll(() =>
				page.evaluate(() => (window as unknown as { __pendingFrames: number }).__pendingFrames),
			)
			.toBe(0);

		await page.getByTestId("graphics-mode-enhanced").click();
		await expect(page.getByTestId("space-backdrop")).toHaveAttribute("data-running", "true");
	}

	await page.getByTestId("graphics-mode-classic").click();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await expect
		.poll(() =>
			page.evaluate(() => (window as unknown as { __pendingFrames: number }).__pendingFrames),
		)
		.toBe(0);
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1500");

	expect(errors).toEqual([]);
});

test("animates a wormhole warp with a hyperspace streak", async ({ page }) => {
	const errors = await openGame(page);
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");

	await primeDice(page, [[3, 4]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("fx-warp")).toBeVisible();
	await expect(page.getByTestId("fx-warp")).toHaveAttribute("data-player-id", "0");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "21");
	await expect(page.getByTestId("latest-log")).toContainText("warped 14 spaces");
	await expect(tokenAt(page, 21, 0)).toBeVisible();

	// Re-entering Enhanced must not replay a transition that already animated.
	await page.getByTestId("graphics-mode-classic").click();
	await page.getByTestId("graphics-mode-enhanced").click();
	await expect(page.locator('[data-testid^="travel-ship-"]')).toHaveCount(0);
	await expect(page.getByTestId("fx-warp")).toHaveCount(0);
	await expect(tokenAt(page, 21, 0)).toBeVisible();

	expect(errors).toEqual([]);
});

test("swirls a vortex ring when a ship is trapped in the Black Hole", async ({ page }) => {
	const errors = await openGame(page);
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");
	await primeDice(page, [
		[6, 6],
		[1, 1],
		[1, 1],
	]);

	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();

	await expect(page.getByTestId("fx-black-hole")).toBeVisible();
	await expect(page.getByTestId("fx-black-hole")).toHaveAttribute("data-space-index", "14");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "14");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-trapped", "true");
	await expect(page.getByTestId("tile-14")).toHaveAttribute("data-black-hole-active", "true");

	expect(errors).toEqual([]);
});

test("floats a +200 CR badge when a ship flies past Earth", async ({ page }) => {
	const errors = await openGame(page);
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");
	await primeDice(page, [
		[6, 6],
		[1, 1],
		[6, 6],
		[1, 1],
		[1, 1],
		[1, 1],
		[1, 3],
	]);

	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();
	await advanceTurn(page);
	await page.getByTestId("roll-button").click();

	await expect(page.getByTestId("fx-earth-flyby")).toBeVisible();
	await expect(page.getByTestId("fx-earth-flyby")).toContainText("+200 CR");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "2");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1700");

	expect(errors).toEqual([]);
});
