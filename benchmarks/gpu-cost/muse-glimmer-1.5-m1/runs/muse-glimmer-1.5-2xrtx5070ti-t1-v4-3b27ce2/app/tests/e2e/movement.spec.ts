import { expect, type Page, test } from "@playwright/test";

// Reduced motion makes choreography instant, so settled positions are
// observable immediately; the dice queue keeps every roll deterministic.
test.use({ reducedMotion: "reduce" });

async function launch(page: Page, queue: number[]) {
	await page.addInitScript((q: number[]) => {
		window.__xspaceDiceQueue = [...q];
	}, queue);
	await page.goto("/");
	await expect(page.getByRole("button", { name: "LAUNCH MISSION" })).toBeVisible();
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.getByRole("button", { name: "ROLL DICE" })).toBeVisible();
}

function token(page: Page, player: number) {
	return page.locator(`[data-player="${player}"]`);
}

async function roll(page: Page, player: number, position: number) {
	await page.getByRole("button", { name: "ROLL DICE" }).click();
	await expect(token(page, player)).toHaveAttribute("data-position", String(position));
}

async function endTurn(page: Page, nextPlayer: number) {
	await page.getByRole("button", { name: "END TURN" }).click();
	await expect(page.locator("[data-active-player]")).toHaveAttribute(
		"data-active-player",
		String(nextPlayer),
	);
}

test("wrap-around from 26 to 2 grants the Earth payout", async ({ page }) => {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	// P1: 12, 24, 26, then 4 -> 2 (wrap, +200); P2 takes dummy 2s between turns.
	await launch(page, [6, 6, 1, 1, 6, 6, 1, 1, 1, 1, 1, 1, 2, 2]);
	await roll(page, 0, 12);
	await endTurn(page, 1);
	await roll(page, 1, 2);
	await endTurn(page, 0);
	await roll(page, 0, 24);
	await endTurn(page, 1);
	await roll(page, 1, 4);
	await endTurn(page, 0);
	await roll(page, 0, 26);
	await endTurn(page, 1);
	await roll(page, 1, 6);
	await endTurn(page, 0);
	await roll(page, 0, 2);
	await expect(page.locator("[data-active-player]")).toHaveAttribute("data-active-credits", "1700");
	expect(errors).toEqual([]);
});

test("Wormhole Alpha warps 7 to 21", async ({ page }) => {
	await launch(page, [3, 4]);
	await roll(page, 0, 21);
	await expect(page.locator("[data-active-player]")).toHaveAttribute("data-active-credits", "1500");
});

test("Wormhole Beta warps 21 to 7 and grants Earth", async ({ page }) => {
	// 12 -> 12, then 9 -> 21 (warp to 7, +200)
	await launch(page, [6, 6, 4, 5]);
	await roll(page, 0, 12);
	await roll(page, 0, 7);
	await expect(page.locator("[data-active-player]")).toHaveAttribute("data-active-credits", "1700");
});

test("Black Hole traps, non-doubles holds, doubles escape with movement", async ({ page }) => {
	// P1: 12, then 2 -> 14 trap; P2: 2, 5, then 2 lands on Wormhole Alpha -> 21;
	// P1: 3 (held), then doubles 6 -> 20
	await launch(page, [6, 6, 1, 1, 1, 1, 1, 2, 1, 2, 1, 1, 3, 3]);
	await roll(page, 0, 12);
	await endTurn(page, 1);
	await roll(page, 1, 2);
	await endTurn(page, 0);
	await roll(page, 0, 14);
	await expect(page.getByText("EVENT HORIZON", { exact: true })).toBeVisible();
	await endTurn(page, 1);
	await roll(page, 1, 5);
	await endTurn(page, 0);
	await roll(page, 0, 14); // held, non-doubles
	await endTurn(page, 1);
	await roll(page, 1, 21); // 5 + 2 = 7, warped to 21
	await endTurn(page, 0);
	await roll(page, 0, 20);
});
