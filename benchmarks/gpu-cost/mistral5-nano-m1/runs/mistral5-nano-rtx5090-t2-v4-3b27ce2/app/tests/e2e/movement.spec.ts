import { expect, type Page, test } from "@playwright/test";
import type { DiceRoll, DieValue, PlayerCount } from "../../src/lib/engine/types";

const browserErrors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
	const errors: string[] = [];
	browserErrors.set(page, errors);
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
});

test.afterEach(({ page }) => {
	const errors = browserErrors.get(page) ?? [];
	browserErrors.delete(page);
	expect(errors).toEqual([]);
});

async function launch(page: Page, count: PlayerCount = 2): Promise<void> {
	await page.goto("/?test=1");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	if (count !== 2) await page.getByRole("button", { name: `${count} PILOTS` }).click();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
	await expect(page.locator(".board-tile")).toHaveCount(28);
}

async function queue(page: Page, ...rolls: DiceRoll[]): Promise<void> {
	await page.evaluate((dice) => {
		const api = window.__spaceMonopolyTest;
		if (!api) throw new Error("Typed test seam is unavailable");
		api.queueDice(...dice);
	}, rolls);
}

async function roll(
	page: Page,
	playerId: number,
	first: DieValue,
	second: DieValue,
	expectedPosition: number,
): Promise<void> {
	await queue(page, { first, second });
	await page.locator('[data-action="roll"]').click();
	const token = page.locator(`[data-player-token="${playerId}"]`);
	await expect(token).toHaveAttribute("data-space", String(expectedPosition));
	await expect(token).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
}

async function endTurn(page: Page, nextPlayer: number): Promise<void> {
	await page.locator('[data-action="end-turn"]').click();
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
	await expect(page.locator("[data-active-player]")).toHaveAttribute(
		"data-active-player",
		String(nextPlayer),
	);
}

async function takeTurn(
	page: Page,
	playerId: number,
	nextPlayer: number,
	first: DieValue,
	second: DieValue,
	expectedPosition: number,
): Promise<void> {
	await roll(page, playerId, first, second, expectedPosition);
	await endTurn(page, nextPlayer);
}

test("normal motion locks dice and preserves flight depth without blind sleeps", async ({
	page,
}) => {
	await launch(page);
	await expect(page.locator(".dice-total strong")).toHaveText("—");
	await expect(page.locator(".dice-cubes")).toHaveAttribute("aria-hidden", "true");
	await queue(page, { first: 1, second: 2 });
	await page.locator('[data-action="roll"]').click();

	const tray = page.locator(".dice-tray");
	await expect(tray).toHaveAttribute("data-phase", "tumble");
	await expect(tray).toHaveAttribute("data-revealed", "false");
	await expect(tray).toHaveAttribute("aria-label", "Dice tray tumbling");
	await expect(tray.locator(".dice-total strong")).toHaveText("—");
	const flight = page.locator("[data-flight-layer]");
	await expect(flight).toBeVisible();
	expect(await flight.evaluate((element) => getComputedStyle(element).perspective)).not.toBe(
		"none",
	);

	await expect(tray).toHaveAttribute("data-phase", "idle");
	await expect(tray).toHaveAttribute("data-revealed", "true");
	await expect(tray).toHaveAttribute("aria-label", "Dice tray: 1 and 2");
	await expect(tray.locator(".dice-total strong")).toHaveText("3");
	const token = page.locator('[data-player-token="0"]');
	await expect(token).toHaveAttribute("data-space", "3");
	await expect(token).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
});

test("normal motion warp reveals the exit reticle and shockwave after entry", async ({ page }) => {
	await launch(page);
	const entry = page.locator('.board-tile[data-space="7"]');
	await page.evaluate(() => {
		const entryTile = document.querySelector('.board-tile[data-space="7"]');
		const destinationTile = document.querySelector('.board-tile[data-space="21"]');
		if (!entryTile || !destinationTile) throw new Error("warp tiles unavailable");
		const events: string[] = [];
		const record = () => {
			events.push(
				[
					entryTile.getAttribute("data-effect") ?? "",
					entryTile.getAttribute("data-active") ?? "",
					destinationTile.getAttribute("data-effect") ?? "",
					destinationTile.getAttribute("data-active") ?? "",
				].join("|"),
			);
			document.documentElement.dataset.warpTrace = events.join(";");
		};
		const observer = new MutationObserver(record);
		for (const tile of [entryTile, destinationTile]) {
			observer.observe(tile, {
				attributes: true,
				attributeFilter: ["data-effect", "data-active"],
			});
		}
		record();
	});
	await queue(page, { first: 3, second: 4 });
	await page.locator('[data-action="roll"]').click();

	await expect(entry).toHaveAttribute("data-effect", /warp/);
	await expect(entry).toHaveAttribute("data-active", "true");
	expect(
		(await page.locator('.board-tile[data-space="21"]').getAttribute("data-effect")) ?? "",
	).not.toContain("warp");
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
	const trace = await page.locator("html").getAttribute("data-warp-trace");
	const states = trace?.split(";") ?? [];
	const entryIndex = states.findIndex((state) => {
		const [entryEffect, entryActive, destinationEffect] = state.split("|");
		return (
			entryEffect?.includes("warp") === true &&
			entryActive === "true" &&
			!destinationEffect?.includes("warp")
		);
	});
	const exitIndex = states.findIndex((state) => {
		const [, , destinationEffect, destinationActive] = state.split("|");
		return destinationEffect?.includes("warp") === true && destinationActive === "true";
	});
	expect(entryIndex).toBeGreaterThanOrEqual(0);
	expect(exitIndex).toBeGreaterThan(entryIndex);
	await expect(page.locator('[data-player-token="0"]')).toHaveAttribute("data-space", "21");
	await expect(page.locator('[data-player-token="0"]')).toHaveAttribute("data-settled", "true");
	await expect(page.locator('[data-player-standing="0"] strong')).toHaveText("1,500 CR");
});

test.describe("deterministic movement and special spaces", () => {
	test.use({ reducedMotion: "reduce" });

	test("wraps from 26 through Earth to 2 and credits one mission grant", async ({ page }) => {
		await launch(page);
		await takeTurn(page, 0, 1, 6, 6, 12);
		await takeTurn(page, 1, 0, 1, 1, 2);
		await takeTurn(page, 0, 1, 6, 6, 24);
		await takeTurn(page, 1, 0, 1, 1, 4);
		await takeTurn(page, 0, 1, 1, 1, 26);
		await takeTurn(page, 1, 0, 1, 1, 6);
		await roll(page, 0, 2, 2, 2);
		await expect(page.locator('[data-player-standing="0"] strong')).toHaveText("1,700 CR");
	});

	test("warps Alpha to Beta without chaining the paired portal", async ({ page }) => {
		await launch(page);
		await roll(page, 0, 3, 4, 21);
		await expect(page.locator('[data-player-token="0"]')).toHaveAttribute("data-space", "21");
		await expect(page.locator('[data-player-standing="0"] strong')).toHaveText("1,500 CR");
	});

	test("warps Beta to Alpha and awards the Earth passage", async ({ page }) => {
		await launch(page);
		await takeTurn(page, 0, 1, 6, 6, 12);
		await takeTurn(page, 1, 0, 1, 1, 2);
		await takeTurn(page, 0, 1, 3, 4, 19);
		await takeTurn(page, 1, 0, 1, 1, 4);
		await roll(page, 0, 1, 1, 7);
		await expect(page.locator('[data-player-standing="0"] strong')).toHaveText("1,700 CR");
	});

	test("traps on Black Hole and releases on doubles", async ({ page }) => {
		await launch(page);
		await takeTurn(page, 0, 1, 6, 6, 12);
		await takeTurn(page, 1, 0, 1, 1, 2);
		await roll(page, 0, 1, 1, 14);
		await expect(page.locator('[data-player-token="0"]')).toHaveAttribute("data-space", "14");
		await expect(page.getByText("EVENT HORIZON · 0/3")).toBeVisible();
		const trappedToken = page.locator('.board-tile[data-space="14"] [data-player-token="0"]');
		await expect(trappedToken).toHaveAttribute("data-trapped", "true");
		const reducedStyle = await trappedToken.evaluate((element) => ({
			transform: getComputedStyle(element).transform,
			animation: getComputedStyle(element).animationName,
		}));
		expect(reducedStyle).toEqual({ transform: "none", animation: "none" });
		await expect(page.locator(".capture-fx.persistent")).toBeHidden();
		await page.emulateMedia({ reducedMotion: "no-preference" });
		await expect
			.poll(() => trappedToken.evaluate((element) => getComputedStyle(element).animationName))
			.toContain("trapped-hover");
		await page.emulateMedia({ reducedMotion: "reduce" });
		await expect
			.poll(() => trappedToken.evaluate((element) => getComputedStyle(element).animationName))
			.toBe("none");
		await endTurn(page, 1);
		await takeTurn(page, 1, 0, 1, 1, 4);
		await roll(page, 0, 2, 2, 18);
		await expect(page.getByText("FLIGHT CLEAR")).toBeVisible();
	});

	test("offers and executes a paid Black Hole escape", async ({ page }) => {
		await launch(page);
		await takeTurn(page, 0, 1, 6, 6, 12);
		await takeTurn(page, 1, 0, 1, 1, 2);
		await roll(page, 0, 1, 1, 14);
		await endTurn(page, 1);
		await takeTurn(page, 1, 0, 1, 1, 4);
		await roll(page, 0, 1, 2, 14);
		await expect(page.locator('[data-action="pay-fuel"]')).toBeVisible();
		await page.locator('[data-action="pay-fuel"]').click();
		await expect(page.locator('[data-player-token="0"]')).toHaveAttribute("data-space", "17");
		await expect(page.locator('[data-player-token="0"]')).toHaveAttribute("data-settled", "true");
		await expect(page.locator('[data-player-standing="0"] strong')).toHaveText("1,450 CR");
	});

	test("keeps four ship docks and the HUD usable without horizontal overflow", async ({ page }) => {
		await launch(page, 4);
		await expect(page.locator(".token-dock")).toHaveCount(28);
		const scrollY = await page.evaluate(() => window.scrollY);
		expect(scrollY).toBe(0);
		const metrics = await page.evaluate(() => ({
			width: window.innerWidth,
			scrollWidth: document.documentElement.scrollWidth,
			tiles: document.querySelectorAll(".board-tile").length,
		}));
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width);
		expect(metrics.tiles).toBe(28);
		if (test.info().project.name === "mobile-chromium") {
			const adjacent = await page.evaluate(() => {
				const third = document
					.querySelector('.board-tile[data-space="3"]')
					?.getBoundingClientRect();
				const fourth = document
					.querySelector('.board-tile[data-space="4"]')
					?.getBoundingClientRect();
				return Boolean(
					third &&
						fourth &&
						Math.abs(third.right - fourth.right) < 2 &&
						Math.abs(fourth.top - third.bottom) < 8,
				);
			});
			expect(adjacent).toBe(true);
			const smallTargets = await page.locator("button:visible").evaluateAll(
				(buttons) =>
					buttons.filter((button) => {
						const rect = button.getBoundingClientRect();
						return rect.width < 44 || rect.height < 44;
					}).length,
			);
			expect(smallTargets).toBe(0);
		}
	});
});
