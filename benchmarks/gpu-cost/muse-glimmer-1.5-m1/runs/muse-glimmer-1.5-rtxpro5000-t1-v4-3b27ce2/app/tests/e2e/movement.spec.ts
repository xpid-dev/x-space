import { expect, type Page, test } from "@playwright/test";

test.use({ reducedMotion: "reduce" });

function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function launch(page: Page, dice: string, players = 2) {
	const errors = collectErrors(page);
	await page.goto(`/?dice=${dice}`);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveCount(0);
	if (players !== 2) await page.getByTestId(`player-count-${players}`).click();
	await page.getByTestId("launch-mission").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("board")).toHaveAttribute("data-choreography", "idle");
	return errors;
}

async function roll(page: Page, shipId: number, expectedPosition: number) {
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId(`ship-${shipId}`)).toHaveAttribute(
		"data-settled-position",
		String(expectedPosition),
	);
	await expect(page.getByTestId("board")).toHaveAttribute("data-choreography", "idle");
}

async function rollAndEnd(page: Page, shipId: number, expectedPosition: number) {
	await roll(page, shipId, expectedPosition);
	await page.getByTestId("end-turn").click();
}

test("setup is first; a roll moves the ship and settles", async ({ page }) => {
	const errors = await launch(page, "2,1");
	await roll(page, 0, 3);
	expect(errors).toEqual([]);
});

test("wrap-around from 26 pays once and lands on 2", async ({ page }) => {
	// P0: 12 → 24 → 26, then 2,2 wraps to 2. P1 rolls 2 each round.
	const errors = await launch(page, "6,6;1,1;6,6;1,1;1,1;1,1;2,2");
	await rollAndEnd(page, 0, 12);
	await rollAndEnd(page, 1, 2);
	await rollAndEnd(page, 0, 24);
	await rollAndEnd(page, 1, 4);
	await rollAndEnd(page, 0, 26);
	await rollAndEnd(page, 1, 6);
	await roll(page, 0, 2);
	await expect(page.getByTestId("standing-0")).toContainText("1,700 CR");
	expect(errors).toEqual([]);
});

test("wormhole alpha warps 7 → 21 with no grant", async ({ page }) => {
	const errors = await launch(page, "3,4");
	await roll(page, 0, 21);
	await expect(page.getByTestId("standing-0")).toContainText("1,500 CR");
	expect(errors).toEqual([]);
});

test("wormhole beta warps 21 → 7 with exactly one Earth grant", async ({ page }) => {
	// P0: warp to 21, then 12 → 5 (+200 lap grant), then 12 → 17, then 4 lands 21 → warp 7 (+200).
	const errors = await launch(page, "3,4;1,1;6,6;1,1;6,6;1,1;2,2");
	await rollAndEnd(page, 0, 21);
	await rollAndEnd(page, 1, 2);
	await rollAndEnd(page, 0, 5);
	await rollAndEnd(page, 1, 4);
	await rollAndEnd(page, 0, 17);
	await rollAndEnd(page, 1, 6);
	await roll(page, 0, 7);
	await expect(page.getByTestId("standing-0")).toContainText("1,900 CR");
	expect(errors).toEqual([]);
});

test("black hole traps, non-doubles stay, doubles escape", async ({ page }) => {
	// P0: 12 → 14 (trap), 1,2 stays, 2,2 escapes to 18.
	const errors = await launch(page, "6,6;1,1;1,1;1,1;1,2;1,1;2,2");
	await rollAndEnd(page, 0, 12);
	await rollAndEnd(page, 1, 2);
	await roll(page, 0, 14);
	await expect(page.getByTestId("standing-0")).toContainText("EVENT HORIZON");
	await page.getByTestId("end-turn").click();
	await rollAndEnd(page, 1, 4);
	await roll(page, 0, 14);
	await expect(page.getByTestId("standing-0")).toContainText("EVENT HORIZON");
	await page.getByTestId("end-turn").click();
	await rollAndEnd(page, 1, 6);
	await roll(page, 0, 18);
	await expect(page.getByTestId("standing-0")).not.toContainText("EVENT HORIZON");
	expect(errors).toEqual([]);
});

test("paid escape frees the ship for 50 CR and consumes the turn", async ({ page }) => {
	// Pay happens on the trapped player's next turn, before rolling.
	const errors = await launch(page, "6,6;1,1;1,1;1,1");
	await rollAndEnd(page, 0, 12);
	await rollAndEnd(page, 1, 2);
	await rollAndEnd(page, 0, 14);
	await rollAndEnd(page, 1, 4);
	await expect(page.getByTestId("standing-0")).toContainText("EVENT HORIZON");
	await page.getByTestId("pay-escape").click();
	await expect(page.getByTestId("standing-0")).not.toContainText("EVENT HORIZON");
	await expect(page.getByTestId("standing-0")).toContainText("1,450 CR");
	await expect(page.getByTestId("roll-dice")).toBeDisabled();
	await page.getByTestId("end-turn").click();
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	expect(errors).toEqual([]);
});
