import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function dismissPending(page: Page) {
	for (let attempt = 0; attempt < 3; attempt += 1) {
		try {
			await expect
				.poll(
					async () =>
						(await page.getByTestId("pass-property").count()) +
						(await page.getByTestId("auction-drop").count()) +
						(await page.getByTestId("skip-upgrade").count()) +
						(await page.getByTestId("dismiss-card").count()) +
						(await page.getByTestId("takeover-pass").count()),
					{ timeout: 400 },
				)
				.toBe(1);
		} catch {
			break;
		}
		if (
			await page
				.getByTestId("auction-drop")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("auction-drop").click();
		} else if (
			await page
				.getByTestId("pass-property")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("pass-property").click();
		} else if (
			await page
				.getByTestId("skip-upgrade")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("skip-upgrade").click();
		} else if (
			await page
				.getByTestId("dismiss-card")
				.isVisible()
				.catch(() => false)
		) {
			await page.getByTestId("dismiss-card").click();
		} else {
			await page.getByTestId("takeover-pass").click();
		}
		await page
			.locator("[data-dialog-overlay]")
			.waitFor({ state: "detached", timeout: 2_000 })
			.catch(() => {});
	}
}

async function startGame(page: Page, dice: string, mode?: "classic" | "enhanced") {
	if (mode) {
		await page.addInitScript((stored) => {
			localStorage.setItem("xspace.graphics.v1", stored);
		}, mode);
	}
	await page.goto(`/?dice=${dice}&deck=no-shuffle`);
	await expect(page.getByTestId("start-match")).toBeVisible();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

async function roll(page: Page) {
	await page.getByTestId("roll-dice").click();
	await dismissPending(page);
}
const endTurn = (page: Page) => page.getByTestId("end-turn").click();

test("toggling Graphics Mode mid-game preserves state and persists across reload", async ({
	page,
}) => {
	const errors = watchErrors(page);
	// No addInitScript: set the mode through the Setup toggle so a reload
	// cannot have an init script reset the stored preference.
	await page.goto("/?dice=6,6,1,1&deck=no-shuffle");
	await expect(page.getByTestId("start-match")).toBeVisible();
	const setupToggle = page.getByTestId("graphics-toggle");
	if ((await setupToggle.getAttribute("aria-checked")) !== "false") await setupToggle.click();
	await expect(setupToggle).toHaveAttribute("aria-checked", "false");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await roll(page); // P0 -> 12 (Jupiter, passed on)
	await endTurn(page);
	const positionBefore = await page.getByTestId("token-0").getAttribute("data-position");
	const creditsBefore = await page.getByTestId("hud-credits").textContent();
	const logCountBefore = await page.locator('[data-testid^="log-entry-"]').count();
	expect(positionBefore).toBe("12");

	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe(positionBefore);
	expect(await page.getByTestId("hud-credits").textContent()).toBe(creditsBefore);
	expect(await page.locator('[data-testid^="log-entry-"]').count()).toBe(logCountBefore);

	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe(positionBefore);

	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect(await page.evaluate(() => localStorage.getItem("xspace.graphics.v1"))).toBe("enhanced");
	await page.reload();
	await expect(page.getByTestId("resume-game")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe(positionBefore);
	expect(errors).toEqual([]);
});

test("prefers-reduced-motion forces Classic HUD even with a stored Enhanced preference", async ({
	browser,
}) => {
	const context = await browser.newContext({
		reducedMotion: "reduce",
		viewport: { width: 1440, height: 900 },
	});
	const page = await context.newPage();
	const errors = watchErrors(page);
	await page.addInitScript(() => {
		localStorage.setItem("xspace.graphics.v1", "enhanced");
	});
	await page.goto("/?dice=3,4&deck=no-shuffle");
	await expect(page.getByTestId("start-match")).toBeVisible();
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("graphics-toggle")).toBeDisabled();
	await expect(page.getByTestId("graphics-mode-control")).toContainText("reduced motion");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await roll(page);
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe("21");
	await expect(page.getByTestId("warp-effect")).toHaveCount(0);
	expect(errors).toEqual([]);
	await context.close();
});

test("Wormhole Warp and Earth flyby effects appear in Enhanced Visuals", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "3,4", "enhanced");
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	await roll(page);
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe("21");
	await expect(page.getByTestId("warp-effect")).toBeVisible();
	await expect(page.getByTestId("warp-effect")).toHaveAttribute("data-from", "7");
	await expect(page.getByTestId("warp-effect")).toHaveAttribute("data-to", "21");
	await expect(page.getByTestId("earth-flyby")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Beta warp pays Earth and shows the flyby badge", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "6,6,1,1,6,3", "enhanced");
	await roll(page); // P0 -> 12
	await endTurn(page);
	await roll(page); // P1 -> 2
	await endTurn(page);
	await roll(page); // P0: 12 + 9 -> 21, warps to 7
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe("7");
	await expect(page.getByTestId("warp-effect")).toHaveAttribute("data-from", "21");
	await expect(page.getByTestId("earth-flyby")).toBeVisible();
	await expect(page.getByTestId("earth-flyby")).toContainText("+200 CR");
	await expect(page.getByTestId("hud-credits")).toContainText("1700");
	expect(errors).toEqual([]);
});

test("wrap-around shows the Earth flyby without a warp effect", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "6,6,1,1,6,6,1,1,1,1,1,1,2,2", "enhanced");
	for (let i = 0; i < 6; i += 1) {
		await roll(page);
		await endTurn(page);
	}
	await roll(page); // 26 -> 2, +200
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe("2");
	await expect(page.getByTestId("earth-flyby")).toBeVisible();
	await expect(page.getByTestId("warp-effect")).toHaveCount(0);
	await expect(page.getByTestId("hud-credits")).toContainText("1700");
	expect(errors).toEqual([]);
});

test("Black Hole vortex persists while trapped and toggles with the mode", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "6,6,1,1,1,1", "enhanced");
	await roll(page); // P0 -> 12
	await endTurn(page);
	await roll(page); // P1 -> 2
	await endTurn(page);
	await roll(page); // P0 -> 14, trapped
	expect(await page.getByTestId("token-0").getAttribute("data-trapped")).toBe("true");
	await expect(page.getByTestId("black-hole-vortex")).toBeVisible();

	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("black-hole-vortex")).toHaveCount(0);
	expect(await page.getByTestId("token-0").getAttribute("data-trapped")).toBe("true");

	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("black-hole-vortex")).toBeVisible();
	expect(errors).toEqual([]);
});

test("warp effect expires and does not reappear when toggling back to Enhanced", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await startGame(page, "3,4", "enhanced");
	await roll(page);
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe("21");
	await expect(page.getByTestId("warp-effect")).toBeVisible();
	await expect(page.getByTestId("warp-effect")).toHaveCount(0, { timeout: 5_000 });
	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	await expect(page.getByTestId("warp-effect")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Earth flyby expires and does not reappear when toggling back to Enhanced", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await startGame(page, "6,6,1,1,6,3", "enhanced");
	await roll(page); // P0 -> 12
	await endTurn(page);
	await roll(page); // P1 -> 2
	await endTurn(page);
	await roll(page); // P0: 12 + 9 -> 21, warps to 7, +200 CR
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe("7");
	await expect(page.getByTestId("earth-flyby")).toBeVisible();
	await expect(page.getByTestId("earth-flyby")).toHaveCount(0, { timeout: 5_000 });
	await expect(page.getByTestId("warp-effect")).toHaveCount(0);
	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toBeVisible();
	await expect(page.getByTestId("earth-flyby")).toHaveCount(0);
	await expect(page.getByTestId("warp-effect")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("double toggling then rolling leaves exactly one backdrop and no errors", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "2,1", "enhanced");
	await expect(page.getByTestId("space-backdrop")).toHaveCount(1);
	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(0);
	await page.getByTestId("graphics-toggle").click();
	await expect(page.getByTestId("space-backdrop")).toHaveCount(1);
	await roll(page);
	expect(await page.getByTestId("token-0").getAttribute("data-position")).toBe("3");
	expect(errors).toEqual([]);
});
