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

async function readSave(page: Page) {
	return page.evaluate(() => {
		const raw = window.localStorage.getItem("x-space.save");
		const version = window.localStorage.getItem("x-space.save.version");
		return { raw, version, parsed: raw ? JSON.parse(raw) : null };
	});
}

async function buyVenusAndEndTurn(page: Page): Promise<void> {
	await primeDice(page, [[1, 1]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("buy-property-button").click();
	await expect(page.getByTestId("purchase-dialog")).toBeHidden();
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("roll-button")).toBeEnabled();
}

function activeSnapshot(page: Page) {
	return page.getByTestId("active-player").evaluate((element) => ({
		playerId: element.getAttribute("data-player-id"),
		position: element.getAttribute("data-position"),
		credits: element.getAttribute("data-credits"),
	}));
}

test("auto-saves the exact state and resumes it after a reload", async ({ page }) => {
	const errors = await openGame(page);

	await buyVenusAndEndTurn(page);
	const before = await activeSnapshot(page);

	const stored = await readSave(page);
	expect(stored.parsed?.schemaVersion).toBe(1);
	expect(stored.version).toBe("1");
	expect(stored.parsed?.state.ownership["2"]?.ownerId).toBe(0);

	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible();
	await expect(page.getByTestId("resume-status")).toContainText("In progress");
	await expect(page.getByTestId("resume-turn")).toContainText("Round");
	await expect(page.getByTestId("resume-game-button")).toBeVisible();

	await page.getByTestId("resume-game-button").click();
	await expect(page.getByTestId("resume-dialog")).toBeHidden();
	await expect(page.getByTestId("board")).toBeVisible();

	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "1");
	expect(await activeSnapshot(page)).toEqual(before);
	await expect(page.locator('[data-space-index="2"]')).toHaveAttribute("data-owner-id", "0");
	await expect(page.getByTestId("owner-2")).toContainText("P1");
	await expect(page.getByTestId("autosave-indicator")).toContainText("Auto-save on");

	// The resumed session keeps auto-saving subsequent transitions.
	await primeDice(page, [[3, 4]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	const afterRoll = await readSave(page);
	expect(afterRoll.parsed?.state.lastRoll).toEqual([3, 4]);

	expect(errors).toEqual([]);
});

test("offers a fresh launch that replaces the saved match", async ({ page }) => {
	const errors = await openGame(page);

	await buyVenusAndEndTurn(page);
	await page.reload();
	await expect(page.getByTestId("resume-dialog")).toBeVisible();

	await page.getByTestId("fresh-game-button").click();
	await expect(page.getByTestId("resume-dialog")).toBeHidden();
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-player-id", "0");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "0");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1500");
	await expect(page.locator('[data-testid^="owner-"]')).toHaveCount(0);

	const stored = await readSave(page);
	expect(stored.parsed?.schemaVersion).toBe(1);
	expect(stored.parsed?.state.ownership).toEqual({});

	expect(errors).toEqual([]);
});

test("discards a corrupt save without crashing and starts clean", async ({ page }) => {
	const errors = watchErrors(page);
	await page.addInitScript(() => {
		window.localStorage.setItem("x-space.save", "{ definitely-not-json");
	});

	await page.goto("/");
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).toBeHidden();
	await expect(page.getByTestId("save-notice")).toBeVisible();
	await expect(page.getByTestId("save-notice")).toContainText("could not be restored");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1500");

	await page.getByTestId("dismiss-save-notice").click();
	await expect(page.getByTestId("save-notice")).toBeHidden();

	await primeDice(page, [[3, 4]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	const stored = await readSave(page);
	expect(stored.parsed?.schemaVersion).toBe(1);

	expect(errors).toEqual([]);
});

test("discards an incompatible save schema gracefully", async ({ page }) => {
	const errors = watchErrors(page);
	await page.addInitScript(() => {
		const payload = {
			schemaVersion: 99,
			savedAt: Date.now(),
			state: { players: [] },
		};
		window.localStorage.setItem("x-space.save", JSON.stringify(payload));
		window.localStorage.setItem("x-space.save.version", "99");
	});

	await page.goto("/");
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("resume-dialog")).toBeHidden();
	await expect(page.getByTestId("save-notice")).toBeVisible();
	await expect(page.getByTestId("save-notice")).toContainText("incompatible schema");

	expect(errors).toEqual([]);
});

test("opens the Property Inspector for any tile without disturbing the turn", async ({ page }) => {
	const errors = await openGame(page);
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "0");

	await page.getByTestId("tile-1").click();
	await expect(page.getByTestId("property-inspector")).toBeVisible();
	await expect(page.getByTestId("inspector-title")).toHaveText("Mercury");
	await expect(page.getByTestId("inspector-owner")).toContainText("Unclaimed");
	await expect(page.getByTestId("inspector-upgrade-cost")).toContainText("50 CR");

	// Desktop docks the inspector beside the board instead of covering tiles.
	await expect
		.poll(
			async () => {
				const board = await page.locator(".board-shell").boundingBox();
				const panel = await page
					.getByTestId("property-inspector")
					.locator(".inspector-panel")
					.boundingBox();
				if (!board || !panel) return false;
				return board.x + board.width <= panel.x;
			},
			{ timeout: 3_000, message: "the docked inspector should not overlap the board" },
		)
		.toBe(true);

	const rentTable = page.getByTestId("inspector-rent-table");
	await expect(rentTable.locator("tbody tr")).toHaveCount(5);
	await expect(rentTable).toContainText("Starbase");
	await expect(rentTable).toContainText("250 CR");

	// Read-only inspection: the active player's turn is untouched.
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-position", "0");
	await expect(page.getByTestId("active-player")).toHaveAttribute("data-credits", "1500");
	await expect(page.getByTestId("roll-button")).toBeEnabled();

	// Selecting another tile swaps the dossier in place.
	await page.getByTestId("tile-27").click();
	await expect(page.getByTestId("inspector-title")).toHaveText("The Moon");
	await expect(page.getByTestId("inspector-rent-table")).toContainText("1600 CR");
	await expect(page.getByTestId("tile-27")).toHaveAttribute("aria-expanded", "true");
	await expect(page.getByTestId("tile-1")).toHaveAttribute("aria-expanded", "false");

	await page.getByTestId("inspector-close").click();
	await expect(page.getByTestId("property-inspector")).toBeHidden();

	// Corners describe their mechanic instead of a rent table.
	await page.getByTestId("tile-0").click();
	await expect(page.getByTestId("inspector-title")).toHaveText("Earth");
	await expect(page.getByTestId("property-inspector")).toContainText("Mission Grant");
	await expect(page.getByTestId("inspector-rent-table")).toHaveCount(0);

	await page.keyboard.press("Escape");
	await expect(page.getByTestId("property-inspector")).toBeHidden();
	await expect(page.getByTestId("tile-0")).toBeFocused();

	// Keyboard activation works because each tile is a real button.
	await page.getByTestId("tile-5").focus();
	await page.keyboard.press("Enter");
	await expect(page.getByTestId("inspector-title")).toHaveText("Mars");
	await expect(page.getByTestId("inspector-rent-table")).toContainText("320 CR");

	expect(errors).toEqual([]);
});

test("shows an owned sector's owner and rent in the inspector", async ({ page }) => {
	const errors = await openGame(page);

	await primeDice(page, [
		[1, 1],
		[5, 6],
	]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("purchase-dialog")).toBeVisible();
	await page.getByTestId("buy-property-button").click();
	await page.getByTestId("end-turn-button").click();

	await page.getByTestId("tile-2").click();
	await expect(page.getByTestId("inspector-title")).toHaveText("Venus");
	await expect(page.getByTestId("inspector-owner")).toContainText("Vega");
	await expect(page.getByTestId("inspector-rent-table")).toContainText("20 CR");

	expect(errors).toEqual([]);
});

test("persists the mute toggle across reloads", async ({ page }) => {
	const errors = await openGame(page);

	const toggle = page.getByTestId("mute-toggle");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");

	await toggle.click();
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	expect(await page.evaluate(() => window.localStorage.getItem("x-space.audio.muted"))).toBe(
		"true",
	);

	await page.reload();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute(
		"aria-label",
		"Unmute sound effects",
	);
	await expect(page.getByTestId("resume-dialog")).toBeHidden();

	await page.getByTestId("mute-toggle").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("aria-pressed", "false");
	expect(await page.evaluate(() => window.localStorage.getItem("x-space.audio.muted"))).toBe(
		"false",
	);

	// Sound is enabled again; rolling must not raise audio errors.
	await primeDice(page, [[3, 4]]);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();

	expect(errors).toEqual([]);
});
