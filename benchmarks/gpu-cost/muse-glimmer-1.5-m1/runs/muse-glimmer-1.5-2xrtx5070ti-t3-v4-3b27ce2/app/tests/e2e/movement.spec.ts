import { expect, test } from "@playwright/test";

// Deterministic via ?seed=42 (mulberry32 in +page). Reduced motion makes
// choreography instant so roll-until loops stay well inside the 30s ceiling;
// a separate default-motion test proves the staged flight still settles.
test.use({ reducedMotion: "reduce" });

type StateSnapshot = {
	positions: number[];
	credits: number[];
	trapped: boolean[];
	turns: number[];
	lastRoll: [number, number] | null;
	lastMove: {
		warp: { from: number; to: number } | null;
		trapped: boolean;
		escaped: string | null;
	} | null;
};

async function snapshot(page: import("@playwright/test").Page): Promise<StateSnapshot> {
	return page.evaluate(() => {
		const state = (
			window as unknown as {
				__xspace?: {
					getState: () => {
						players: {
							position: number;
							credits: number;
							inBlackHole: boolean;
							blackHoleTurns: number;
						}[];
						lastRoll: [number, number] | null;
						lastMove: {
							warp: { from: number; to: number } | null;
							trapped: boolean;
							escaped: string | null;
						} | null;
					} | null;
				};
			}
		).__xspace?.getState();
		return {
			positions: state?.players.map((p) => p.position) ?? [],
			credits: state?.players.map((p) => p.credits) ?? [],
			trapped: state?.players.map((p) => p.inBlackHole) ?? [],
			turns: state?.players.map((p) => p.blackHoleTurns) ?? [],
			lastRoll: state?.lastRoll ?? null,
			lastMove: state?.lastMove ?? null,
		};
	});
}

async function rollOnce(page: import("@playwright/test").Page): Promise<void> {
	const before = JSON.stringify(await snapshot(page));
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	await expect
		.poll(async () => JSON.stringify(await snapshot(page)), { timeout: 5_000 })
		.not.toBe(before);
	await expect
		.poll(async () =>
			page.evaluate(
				() =>
					(
						window as unknown as { __xspace?: { isAnimating: () => boolean } }
					).__xspace?.isAnimating() ?? false,
			),
		)
		.toBe(false);
}

async function launch(page: import("@playwright/test").Page, seed = 42): Promise<void> {
	await page.goto(`/?seed=${seed}`);
	await expect(page.getByRole("button", { name: /LAUNCH MISSION/i })).toBeVisible();
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator("[data-space]").first()).toBeVisible();
	await expect(page.locator(".tile")).toHaveCount(28);
}

async function tokenSpace(
	page: import("@playwright/test").Page,
	player = "vanguard",
): Promise<number> {
	const token = page.locator(`[data-player="${player}"]`).first();
	await expect(token).toBeVisible();
	return Number(await token.getAttribute("data-space"));
}

test("setup is the first screen and launching shows 28 tiles with ships docked at Earth", async ({
	page,
}) => {
	await launch(page);
	expect(await tokenSpace(page)).toBe(0);
	const state = await snapshot(page);
	expect(state.positions).toEqual([0, 0]);
});

test("rolling settles the token on the engine position", async ({ page }) => {
	await launch(page);
	await rollOnce(page);
	const state = await snapshot(page);
	expect(await tokenSpace(page)).toBe(state.positions[0]);
});

test("wrap-around past Earth credits +200", async ({ page }) => {
	await launch(page);
	for (let i = 0; i < 80; i++) {
		await rollOnce(page);
		const state = await snapshot(page);
		if ((state.credits[0] ?? 0) >= 1700) {
			expect(await tokenSpace(page)).toBe(state.positions[0]);
			return;
		}
	}
	throw new Error("No Earth payout within 80 rolls");
});

test("wormhole warp settles on the paired wormhole", async ({ page }) => {
	await launch(page);
	for (let i = 0; i < 80; i++) {
		await rollOnce(page);
		const state = await snapshot(page);
		if (state.lastMove?.warp) {
			expect(state.positions[0]).toBe(state.lastMove.warp.to);
			expect(await tokenSpace(page)).toBe(state.lastMove.warp.to);
			return;
		}
	}
	throw new Error("No wormhole warp within 80 rolls");
});

test("Black Hole trap then escape (doubles or auto-pay)", async ({ page }) => {
	await launch(page);
	for (let i = 0; i < 80 && !(await snapshot(page)).trapped[0]; i++) await rollOnce(page);
	const trapped = await snapshot(page);
	expect(trapped.trapped[0]).toBe(true);
	expect(await tokenSpace(page)).toBe(14);
	for (let i = 0; i < 20 && (await snapshot(page)).trapped[0]; i++) await rollOnce(page);
	const freed = await snapshot(page);
	expect(freed.trapped[0]).toBe(false);
	expect(freed.lastMove?.escaped).toBeTruthy();
	expect(await tokenSpace(page)).toBe(freed.positions[0]);
});

test("default motion: a roll's staged flight settles on the engine position", async ({
	browser,
}) => {
	const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
	const page = await context.newPage();
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	await launch(page, 7);
	await page.getByRole("button", { name: /ROLL DICE/i }).click();
	await expect
		.poll(
			async () =>
				page.evaluate(
					() =>
						(
							window as unknown as { __xspace?: { isAnimating: () => boolean } }
						).__xspace?.isAnimating() ?? false,
				),
			{ timeout: 5_000 },
		)
		.toBe(false);
	const state = await snapshot(page);
	expect(await tokenSpace(page)).toBe(state.positions[0]);
	expect(errors).toEqual([]);
	await context.close();
});
