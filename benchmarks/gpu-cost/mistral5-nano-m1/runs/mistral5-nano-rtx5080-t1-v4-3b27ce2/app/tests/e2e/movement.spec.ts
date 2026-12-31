import { expect, type Page, test } from "@playwright/test";
import type { DicePair } from "../../src/lib/engine/types";
import type { TestScenario } from "../../src/lib/test-api";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function launch(page: Page, players: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByText(/MISSION BRIEFING/i).first()).toBeVisible();
	if (players !== 2) {
		await page.getByRole("button", { name: `${players} PILOTS`, exact: true }).click();
	}
	await page.getByRole("button", { name: /LAUNCH MISSION/i }).click();
	await expect(page.locator("[data-command-deck]")).toBeVisible();
}

async function useReducedMotion(page: Page): Promise<void> {
	await page.emulateMedia({ reducedMotion: "reduce" });
}

async function scenario(page: Page, value: TestScenario): Promise<void> {
	await page.evaluate((input: TestScenario) => {
		const api = window.__spaceMonopolyTest;
		if (!api) throw new Error("E2E API is not installed");
		api.setScenario(input);
	}, value);
}

async function queueDice(page: Page, dice: DicePair): Promise<void> {
	await page.evaluate((input: DicePair) => {
		const api = window.__spaceMonopolyTest;
		if (!api) throw new Error("E2E API is not installed");
		api.queueDice(input);
	}, dice);
}

async function roll(page: Page, paid = false): Promise<void> {
	const button = paid
		? page.getByRole("button", { name: /PAY 50 CR \+ ROLL/i })
		: page.getByRole("button", { name: /ROLL DICE|ROLL WITHOUT FUEL/i });
	await button.click();
}

async function expectPosition(page: Page, playerId: number, position: number): Promise<void> {
	const token = page.locator(`.token-layer [data-player-id="${playerId}"]`);
	await expect(token).toHaveAttribute("data-position", String(position));
	await expect(token).toHaveAttribute("data-settled", "true");
}

async function expectCredits(page: Page, credits: string): Promise<void> {
	await expect(page.locator(".active-readout strong")).toHaveText(credits);
}

function expectNoErrors(errors: string[]): void {
	expect(errors).toEqual([]);
}

test("Setup launches fleets and wrap-around movement pays Earth once", async ({ page }) => {
	const errors = watchErrors(page);
	await useReducedMotion(page);
	await launch(page);
	await expect(page.locator(".board-tile")).toHaveCount(28);
	await expect(page.locator(".token-layer .fleet-token")).toHaveCount(2);
	await scenario(page, { playerId: 0, position: 26, credits: 1500 });
	await queueDice(page, [2, 2]);
	await roll(page);
	await expectPosition(page, 0, 2);
	await expectCredits(page, "1,700 CR");
	await page.getByRole("button", { name: /END TURN/i }).click();
	await expect(page.locator("[data-command-deck]")).toHaveAttribute("data-active-player", "1");
	expectNoErrors(errors);
});

test("both wormholes settle at their paired sectors with correct grants", async ({ page }) => {
	const errors = watchErrors(page);
	await useReducedMotion(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 5, credits: 1500 });
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectPosition(page, 0, 21);
	await expectCredits(page, "1,500 CR");
	await expect(page.locator(".dispatch-log")).toContainText("Wormhole Alpha");

	await scenario(page, { playerId: 0, position: 19, credits: 1500 });
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectPosition(page, 0, 7);
	await expectCredits(page, "1,700 CR");
	await expect(page.locator(".dispatch-log")).toContainText("Wormhole Beta");
	expectNoErrors(errors);
});

test("warp exit shockwave uses the planned post-warp duration", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 19, credits: 1500 });
	await queueDice(page, [1, 1]);
	await roll(page);
	const exit = page.locator('[data-tile-index="7"] .warp-exit');
	await expect(exit).toBeVisible();
	await expect(exit).toHaveCSS("animation-duration", "0.43s");
	await expect(exit).toHaveCount(0);
	await expectPosition(page, 0, 7);
	expectNoErrors(errors);
});

test("Black Hole capture and doubles release are observable", async ({ page }) => {
	const errors = watchErrors(page);
	await useReducedMotion(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 12, credits: 1500 });
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectPosition(page, 0, 14);
	await expect(page.locator(".horizon-alert")).toBeVisible();

	await scenario(page, {
		playerId: 0,
		position: 14,
		credits: 1500,
		blackHole: { status: "trapped", turns: 1 },
	});
	await queueDice(page, [2, 2]);
	await roll(page);
	await expectPosition(page, 0, 18);
	await expect(page.locator(".horizon-alert")).toHaveCount(0);
	expectNoErrors(errors);
});

test("paid escape and third-turn auto-pay use fuel and movement", async ({ page }) => {
	const errors = watchErrors(page);
	await useReducedMotion(page);
	await launch(page);
	await scenario(page, {
		playerId: 0,
		position: 14,
		credits: 1500,
		blackHole: { status: "trapped", turns: 1 },
	});
	await queueDice(page, [1, 2]);
	await roll(page, true);
	await expectPosition(page, 0, 17);
	await expectCredits(page, "1,450 CR");

	await scenario(page, {
		playerId: 0,
		position: 14,
		credits: 1500,
		blackHole: { status: "trapped", turns: 2 },
	});
	await queueDice(page, [1, 2]);
	await roll(page);
	await expectPosition(page, 0, 17);
	await expectCredits(page, "1,450 CR");
	expectNoErrors(errors);
});

test("four-player setup and reduced-motion movement settle instantly", async ({ page }) => {
	const errors = watchErrors(page);
	await useReducedMotion(page);
	await launch(page, 4);
	await expect(page.locator(".token-layer .fleet-token")).toHaveCount(4);
	await scenario(page, { playerId: 0, position: 26, credits: 1500 });
	await queueDice(page, [2, 2]);
	await roll(page);
	await expectPosition(page, 0, 2);
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible();
	await expect(page.locator('[data-tumbling="false"]')).toBeVisible();
	expectNoErrors(errors);
});

test("normal motion runs staged dice and flight before settled assertions", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 0, credits: 1500 });
	await queueDice(page, [1, 2]);
	await roll(page);
	await expect(page.locator('[data-tumbling="true"]')).toBeVisible();
	await expect(page.locator('[data-board-settled="false"]')).toBeVisible();
	await expectPosition(page, 0, 3);
	await expect(page.locator('[data-dice-total="3"]')).toBeVisible();
	expectNoErrors(errors);
});

test("New Game cancels an in-flight turn without stale board state", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 0, credits: 1500 });
	await queueDice(page, [6, 6]);
	await roll(page);
	await expect(page.locator('[data-board-settled="false"]')).toBeVisible();
	await page.getByRole("button", { name: /NEW GAME/i }).click();
	await expect(page.getByText(/MISSION BRIEFING/i).first()).toBeVisible();
	await expect(page.locator("[data-command-deck]")).toHaveCount(0);
	expectNoErrors(errors);
});

test("Earth flyby starts at the crossing and fades cleanly", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 26, credits: 1500 });
	await queueDice(page, [1, 1]);
	await roll(page);
	await expect(page.locator(".earth-flyby")).toHaveCount(0);
	await expect(page.locator(".earth-flyby")).toBeVisible();
	await expect(page.locator('.token-layer [data-player-id="0"]')).toHaveAttribute(
		"data-position",
		"0",
	);
	await expect(page.locator(".earth-flyby")).toHaveCount(0);
	await expectPosition(page, 0, 0);
	expectNoErrors(errors);
});

test("trapped ship keeps its orbital hover until released", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 12, credits: 1500 });
	await queueDice(page, [1, 1]);
	await roll(page);
	await expectPosition(page, 0, 14);
	const token = page.locator('.token-layer [data-player-id="0"]');
	await expect(token).toHaveAttribute("data-trapped", "true");
	await expect(token).toHaveAttribute("data-flight", "none");
	await expect(token.locator(".horizon-orbit")).toBeVisible();

	await useReducedMotion(page);
	await scenario(page, {
		playerId: 0,
		position: 14,
		credits: 1500,
		blackHole: { status: "trapped", turns: 1 },
	});
	await queueDice(page, [2, 2]);
	await roll(page);
	await expectPosition(page, 0, 18);
	await expect(token).toHaveAttribute("data-trapped", "false");
	await expect(token.locator(".horizon-orbit")).toHaveCount(0);
	expectNoErrors(errors);
});

test("blocked roll preserves the trapped ship hover throughout the turn", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page);
	await scenario(page, {
		playerId: 0,
		position: 14,
		credits: 1500,
		blackHole: { status: "trapped", turns: 0 },
	});
	await queueDice(page, [1, 2]);
	await roll(page);
	const token = page.locator('.token-layer [data-player-id="0"]');
	await page.waitForFunction(() => {
		const tumbling = document.querySelector("[data-tumbling]")?.getAttribute("data-tumbling");
		const board = document
			.querySelector("[data-board-settled]")
			?.getAttribute("data-board-settled");
		return tumbling === "true" && board === "false";
	});
	const duringRoll = await page.evaluate(() => {
		const token = document.querySelector('.token-layer [data-player-id="0"]');
		return {
			position: token?.getAttribute("data-position"),
			settled: token?.getAttribute("data-settled"),
			trapped: token?.getAttribute("data-trapped"),
			orbitCount: token?.querySelectorAll(".horizon-orbit").length ?? 0,
		};
	});
	expect(duringRoll).toEqual({
		position: "14",
		settled: "false",
		trapped: "true",
		orbitCount: 1,
	});
	await expect(page.locator(".dispatch-log")).toContainText("held in Event Horizon");
	await expectPosition(page, 0, 14);
	await expect(token).toHaveAttribute("data-trapped", "true");
	await expect(token.locator(".horizon-orbit")).toBeVisible();
	expectNoErrors(errors);
});

test("reduced-motion changes fast-forward an active roll", async ({ page }) => {
	const errors = watchErrors(page);
	await launch(page);
	await scenario(page, { playerId: 0, position: 0, credits: 1500 });
	await queueDice(page, [6, 6]);
	await roll(page);
	await expect(page.locator('[data-board-settled="false"]')).toBeVisible();
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.locator('[data-board-settled="true"]')).toBeVisible({ timeout: 500 });
	await expectPosition(page, 0, 12);
	await expect(page.locator('[data-tumbling="false"]')).toBeVisible();
	expectNoErrors(errors);
});

test("mobile layout has no horizontal overflow", async ({ page }) => {
	const errors = watchErrors(page);
	await useReducedMotion(page);
	await launch(page);
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth > window.innerWidth + 1,
	);
	expect(overflow).toBe(false);
	expectNoErrors(errors);
});
