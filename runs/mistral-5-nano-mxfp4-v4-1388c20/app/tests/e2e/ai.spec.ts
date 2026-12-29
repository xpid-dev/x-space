import { expect, type Page, test } from "@playwright/test";

const SAVE_KEY = "space-monopoly.game";
const SETTINGS_KEY = "space-monopoly.settings";

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function resume(page: Page): Promise<void> {
	await expect(page.getByTestId("resume-dialog")).toBeVisible();
	await page.getByTestId("resume-game").click();
	await expect(page.getByTestId("board")).toBeVisible();
}

test("tablet seat controls remain contained and separated", async ({ page }) => {
	await page.setViewportSize({ width: 768, height: 1024 });
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("player-controller-0").selectOption("ai");
	const rowBox = await page.getByTestId("player-config-0").boundingBox();
	const colorBox = await page.getByRole("group", { name: "Player 1 color" }).boundingBox();
	const iconBox = await page.getByRole("group", { name: "Player 1 icon" }).boundingBox();
	const hintBox = await page.locator(".seat-profile-hint").boundingBox();
	const startBox = await page.getByTestId("start-match").boundingBox();
	if (!rowBox || !colorBox || !iconBox || !hintBox || !startBox) {
		throw new Error("Setup controls did not render");
	}
	expect(rowBox.x).toBeGreaterThanOrEqual(0);
	expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(768);
	expect(startBox.x).toBeGreaterThanOrEqual(0);
	expect(startBox.x + startBox.width).toBeLessThanOrEqual(768);
	expect(colorBox.y + colorBox.height).toBeLessThanOrEqual(iconBox.y);
	expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
});

test("AI seat takes a paced turn and persists AI Speed", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?rolls=1,1,2,2");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("player-controller-0").selectOption("ai");
	await page.getByTestId("player-ai-profile-0").selectOption("aggressive");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	if (test.info().project.name === "chromium") {
		expect(page.viewportSize()).toEqual({ width: 1440, height: 900 });
	}
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "0");
	await expect(page.getByTestId("roll-dice")).toBeDisabled();
	await page.getByTestId("ai-speed").selectOption("fast");
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	const speedBox = await page.getByTestId("ai-speed").boundingBox();
	if (!speedBox) throw new Error("AI Speed control did not render");
	expect(speedBox.width).toBeGreaterThanOrEqual(44);
	expect(speedBox.height).toBeGreaterThanOrEqual(44);
	const saved = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(saved.state.players[0]).toMatchObject({ controller: "ai", aiProfile: "aggressive" });
	expect(
		await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), SETTINGS_KEY),
	).toMatchObject({
		aiSpeed: "fast",
	});
	await page.reload();
	await resume(page);
	await expect(page.getByTestId("ai-speed")).toHaveValue("fast");
	expect(errors).toEqual([]);
});

test("AI resynchronizes when reduced motion changes during a paced turn", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?rolls=1,1,2,2");
	await page.getByTestId("player-controller-0").selectOption("ai");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await page.emulateMedia({ reducedMotion: "reduce" });
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "1");
	await expect(page.getByTestId("roll-dice")).toBeEnabled();
	expect(errors).toEqual([]);
});

test("reload resumes an AI-owned save and schedules its replacement timer", async ({ page }) => {
	const errors = watchErrors(page);
	await page.clock.install({ time: new Date("2025-01-01T00:00:00Z") });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/?rolls=1,1,2,2");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	const pauseAt = await page.evaluate(() => Date.now() + 1000);
	await page.clock.pauseAt(pauseAt);
	await page.getByTestId("player-controller-0").selectOption("ai");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "0");
	await expect(page.getByTestId("roll-dice")).toBeDisabled();
	const saved = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(saved.state.currentPlayerIndex).toBe(0);
	expect(saved.state.players[0].controller).toBe("ai");
	await page.reload();
	await resume(page);
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "0");
	await expect(page.getByTestId("roll-dice")).toBeDisabled();
	await page.clock.runFor(749);
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "pending");
	await page.clock.runFor(1);
	await expect(page.getByTestId("dice")).toHaveAttribute("data-values", "1-1");
	expect(errors).toEqual([]);
});

test("starting a new game cancels a pending AI timer without errors", async ({ page }) => {
	const errors = watchErrors(page);
	await page.clock.install({ time: new Date("2025-01-01T00:00:00Z") });
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await page.goto("/?rolls=1,1,2,2");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	const pauseAt = await page.evaluate(() => Date.now() + 1000);
	await page.clock.pauseAt(pauseAt);
	await page.getByTestId("player-controller-0").selectOption("ai");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("game-hud")).toHaveAttribute("data-active-player", "0");
	await page.getByTestId("board-new-game").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
	await page.clock.runFor(750);
	await page.clock.resume();
	await expect(page.getByTestId("board")).toHaveCount(0);
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
	expect(errors).toEqual([]);
});

for (const reducedMotion of ["no-preference", "reduce"] as const) {
	test(`All-AI ${reducedMotion} match presents the winner`, async ({ page }) => {
		const errors = watchErrors(page);
		await page.emulateMedia({ reducedMotion });
		await page.addInitScript((key) => {
			localStorage.setItem(
				key,
				JSON.stringify({ schemaVersion: 1, muted: false, aiSpeed: "fast" }),
			);
		}, SETTINGS_KEY);
		await page.goto("/?scenario=turn-limit");
		await expect(page.getByTestId("setup-screen")).toBeVisible();
		await page.getByTestId("player-controller-0").selectOption("ai");
		await page.getByTestId("player-ai-profile-0").selectOption("conservative");
		await page.getByTestId("player-controller-1").selectOption("ai");
		await page.getByTestId("player-ai-profile-1").selectOption("aggressive");
		await page.getByTestId("modifier-turn-limit").click();
		await page.getByTestId("start-match").click();
		await expect(page.getByTestId("victory-dialog")).toBeVisible();
		await expect(page.getByTestId("game-hud")).toHaveAttribute("data-phase", "victory");
		await expect(page.getByTestId("turn-handoff")).toContainText("Match complete");
		await expect(page.getByTestId("turn-handoff")).not.toContainText("AI is playing");
		expect(errors).toEqual([]);
	});
}

test("legacy v1 save reload migrates seats and writes v3", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?rolls=1,1,2,2");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	const legacy = await page.evaluate((key) => {
		const envelope = JSON.parse(localStorage.getItem(key) ?? "{}");
		envelope.schemaVersion = 1;
		for (const player of envelope.state.players) {
			delete player.controller;
			delete player.aiProfile;
		}
		return envelope;
	}, SAVE_KEY);
	await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
		key: SAVE_KEY,
		value: JSON.stringify(legacy),
	});
	await page.reload();
	await resume(page);
	const migrated = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(migrated.schemaVersion).toBe(3);
	expect(
		migrated.state.players.every((player: { controller: string }) => player.controller === "human"),
	).toBe(true);
	expect(errors).toEqual([]);
});

test("legacy v2 save reload preserves AI metadata and writes v3", async ({ page }) => {
	const errors = watchErrors(page);
	await page.goto("/?rolls=1,1,2,2");
	await page.getByTestId("start-match").click();
	await expect(page.getByTestId("board")).toBeVisible();
	const legacy = await page.evaluate((key) => {
		const envelope = JSON.parse(localStorage.getItem(key) ?? "{}");
		envelope.schemaVersion = 2;
		envelope.state.players[1].controller = "ai";
		envelope.state.players[1].aiProfile = "aggressive";
		return envelope;
	}, SAVE_KEY);
	await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
		key: SAVE_KEY,
		value: JSON.stringify(legacy),
	});
	await page.reload();
	await resume(page);
	const migrated = await page.evaluate(
		(key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
		SAVE_KEY,
	);
	expect(migrated.schemaVersion).toBe(3);
	expect(migrated.state.players[1]).toMatchObject({
		controller: "ai",
		aiProfile: "aggressive",
	});
	expect(errors).toEqual([]);
});
