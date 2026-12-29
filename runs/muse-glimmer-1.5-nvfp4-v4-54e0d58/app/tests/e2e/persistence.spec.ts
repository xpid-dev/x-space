import { expect, type Page, test } from "@playwright/test";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

async function startGame(page: Page, dice: string, deck = "no-shuffle") {
	await page.goto(`/?dice=${dice}&deck=${deck}`);
	await expect(page.getByTestId("start-match")).toBeVisible();
	await page.getByTestId("player-name-0").fill("Ada");
	await page.getByTestId("player-name-1").fill("Bo");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("reload mid-turn offers Resume Game and restores the pending decision", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible(); // Venus, buy pending

	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toContainText("Ada vs Bo");
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("board")).toBeVisible();
	// Exact state restored: the buy dialog is still open, same tile pending.
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("pass-property").click();
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
	// Passing opens an auction for the other pilot; drop out to end it.
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-drop").click();
	await expect(page.getByTestId("auction-dialog")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Start New Game dismisses the resume prompt", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1");
	await page.reload();
	await page.getByTestId("start-new-game").click();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	await expect(page.getByTestId("start-match")).toBeVisible();
	expect(errors).toEqual([]);
});

test("corrupt and incompatible saves reset gracefully", async ({ page }) => {
	for (const bad of ["{not json", JSON.stringify({ version: 999, savedAt: 0, state: {} })]) {
		const errors = watchErrors(page);
		await page.addInitScript((value: string) => {
			localStorage.setItem("xspace.save.v3", value);
		}, bad);
		await page.goto("/");
		await expect(page.getByTestId("start-match")).toBeVisible();
		await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
		await page.getByTestId("start-match").click();
		await expect(page.getByTestId("board")).toBeVisible();
		expect(errors).toEqual([]);
		await page.evaluate(() => localStorage.clear());
	}
});

test("legacy v1 save migrates losslessly on reload and re-saves as v3", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1");
	await page.getByTestId("roll-dice").click();
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	// Rewrite the live v2 save as a legacy v1 save: seat fields stripped,
	// version 1, same pending decision. Reloading must migrate it.
	await page.evaluate(() => {
		const raw = localStorage.getItem("xspace.save.v3");
		if (!raw) throw new Error("expected a v3 save");
		const envelope = JSON.parse(raw) as { state: { players: Record<string, unknown>[] } };
		for (const player of envelope.state.players) {
			delete player.controller;
			delete player.aiProfile;
		}
		localStorage.setItem(
			"xspace.save.v1",
			JSON.stringify({ version: 1, savedAt: 0, state: envelope.state }),
		);
		localStorage.removeItem("xspace.save.v3");
	});
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("board")).toBeVisible();
	// Pending decision survived the migration exactly.
	await expect(page.getByTestId("buy-dialog")).toBeVisible();
	await page.getByTestId("pass-property").click();
	await expect(page.getByTestId("buy-dialog")).toHaveCount(0);
	// Passing opens an auction; drop out so the re-save settles cleanly.
	await expect(page.getByTestId("auction-dialog")).toBeVisible();
	await page.getByTestId("auction-drop").click();
	const saved = await page.evaluate(() => {
		const raw = localStorage.getItem("xspace.save.v3");
		return raw
			? (JSON.parse(raw) as {
					version: number;
					state: { players: { controller?: string; aiProfile?: unknown }[] };
				})
			: null;
	});
	expect(saved?.version).toBe(3);
	expect(saved?.state.players.map((p) => [p.controller, p.aiProfile])).toEqual([
		["human", null],
		["human", null],
	]);
	expect(errors).toEqual([]);
});

test("clicking a tile opens the Property Inspector without disrupting the turn", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1");
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	await page.getByTestId("tile-1").click();
	await expect(page.getByTestId("inspector-1")).toBeVisible();
	await expect(page.getByTestId("inspector-1")).toContainText("Mercury");
	await expect(page.getByTestId("inspector-1")).toContainText("60 CR");
	await expect(page.getByTestId("inspector-1")).toContainText("Starbase");
	await expect(page.getByTestId("inspector-1")).toContainText("Unowned");
	// Turn untouched: same player, still able to roll.
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	await expect(page.getByTestId("turn-banner")).toContainText("Ada");
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("inspector-1")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("mute toggle flips and persists across reload", async ({ page }) => {
	const errors = watchErrors(page);
	await startGame(page, "1,1");
	const toggle = page.getByTestId("mute-toggle");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await page.reload();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("mute-toggle").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "false");
	expect(errors).toEqual([]);
});
