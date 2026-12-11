import { expect, type Page, test } from "@playwright/test";

interface TrackedErrors {
	errors: string[];
}

function trackErrors(page: Page): TrackedErrors {
	const tracked: TrackedErrors = { errors: [] };
	page.on("pageerror", (err) => tracked.errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") tracked.errors.push(msg.text());
	});
	return tracked;
}

async function loadGame(page: Page): Promise<TrackedErrors> {
	const tracked = trackErrors(page);
	await page.goto("/");
	await page.waitForFunction(() => "__SPACE_MONOPOLY__" in window);
	await expect(page.getByTestId("game-board")).toBeVisible();
	return tracked;
}

function snapshot(page: Page) {
	return page.evaluate(() => {
		const state = window.__SPACE_MONOPOLY__.getState();
		return {
			playerCount: state.playerCount,
			currentPlayerIndex: state.currentPlayerIndex,
			turnNumber: state.turnNumber,
			winner: state.winner,
			endingReason: state.endingReason,
			pending: state.pending,
			speed: state.speed,
			players: state.players.map((p) => ({
				id: p.id,
				name: p.name,
				color: p.color,
				icon: p.icon,
				credits: p.credits,
				cards: p.cards,
				position: p.position,
			})),
			ownership: state.ownership,
		};
	});
}

async function script(page: Page, playerIndex: number, position: number, dice: number[]) {
	await page.evaluate(
		({ playerIndex, position, dice }) => {
			window.__SPACE_MONOPOLY__.teleport(playerIndex, position);
			window.__SPACE_MONOPOLY__.setDiceQueue(dice);
		},
		{ playerIndex, position, dice },
	);
}

/** Open the setup screen, configure it, and launch the mission. */
async function launchFromSetup(page: Page, options: { count?: 2 | 3 | 4 } = {}) {
	await page.getByTestId("open-setup-button").click();
	const dialog = page.getByTestId("new-game-setup-dialog");
	await expect(dialog).toBeVisible();
	if (options.count) {
		await page.getByTestId(`setup-count-${options.count}`).click();
	}
	return dialog;
}

test.describe("Milestone 3 — cards, setup & speed modes", () => {
	test("New Game Setup configures players, ships and launches the match", async ({ page }) => {
		const { errors } = await loadGame(page);

		const dialog = await launchFromSetup(page, { count: 3 });
		await page.getByTestId("setup-name-0").fill("Nova");
		await page.getByTestId("setup-name-1").fill("Rex");
		await page.getByTestId("setup-name-2").fill("Zed");
		await page.getByTestId("setup-color-0-fuchsia").click();
		await page.getByTestId("setup-icon-0-radar").click();
		await page.getByTestId("setup-icon-1-orbit").click();
		await page.getByTestId("launch-button").click();

		await expect(dialog).toHaveCount(0);
		await expect(page.getByTestId("game-board")).toBeVisible();

		const state = await snapshot(page);
		expect(state.playerCount).toBe(3);
		expect(state.players.map((p) => p.name)).toEqual(["Nova", "Rex", "Zed"]);
		expect(state.players[0].color).toBe("fuchsia");
		expect(state.players[0].icon).toBe("radar");
		expect(state.players[1].icon).toBe("orbit");
		// The chosen identity is visible in the HUD roster.
		await expect(page.getByTestId("hud")).toHaveAttribute("data-active-player", "0");
		await expect(page.getByTestId("player-roster")).toContainText("Nova");

		expect(errors).toEqual([]);
	});

	test("Quick Start deals 2 unique unowned properties to each player", async ({ page }) => {
		const { errors } = await loadGame(page);

		await launchFromSetup(page);
		await page.getByTestId("toggle-quickStart").click();
		await expect(page.getByTestId("toggle-quickStart")).toBeChecked();
		await page.getByTestId("launch-button").click();

		const state = await snapshot(page);
		expect(state.speed.quickStart).toBe(true);
		const entries = Object.entries(state.ownership);
		expect(entries).toHaveLength(4); // 2 players × 2 deals
		const dealtSpaces = new Set<number>();
		for (const [key, record] of entries) {
			// Every deal is a distinct, previously unowned space.
			expect(dealtSpaces.has(Number(key))).toBe(false);
			dealtSpaces.add(Number(key));
			expect(record.outposts).toBe(0);
		}
		for (const player of state.players) {
			const count = entries.filter(([, record]) => record.owner === player.id).length;
			expect(count).toBe(2);
		}
		// The modifier is advertised in the HUD header and the activity log.
		await expect(page.getByTestId("speed-modifier-badges")).toContainText("Quick Start");
		await expect(page.getByTestId("activity-log")).toContainText("Quick Start");

		expect(errors).toEqual([]);
	});

	test("landing on Cosmic Anomaly reveals a styled card dialog and applies the effect", async ({
		page,
	}) => {
		const { errors } = await loadGame(page);

		// Deterministic draw: Lucky Nebula (+60¢) from the anomaly deck.
		await page.evaluate(() => window.__SPACE_MONOPOLY__.setDrawPile("anomaly", ["lucky-nebula"]));
		await script(page, 0, 2, [1, 1]); // 2 + 2 → space 4 (Cosmic Anomaly)
		await page.getByTestId("roll-button").click();

		const dialog = page.getByTestId("card-dialog");
		await expect(dialog).toBeVisible();
		await expect(dialog).toHaveAttribute("data-deck", "anomaly");
		await expect(dialog).toHaveAttribute("data-card", "lucky-nebula");
		await expect(dialog).toContainText("Lucky Nebula");
		await expect(dialog).toContainText("Cosmic Anomaly");
		await expect(page.getByTestId("active-credits")).toHaveText("1560¢");

		await page.getByTestId("card-dismiss-button").click();
		await expect(dialog).toHaveCount(0);

		const state = await snapshot(page);
		expect(state.players[0].credits).toBe(1560);

		expect(errors).toEqual([]);
	});

	test("Escape Thrusters is kept, shown in the HUD and frees the ship for free", async ({
		page,
	}) => {
		const { errors } = await loadGame(page);

		await page.evaluate(() =>
			window.__SPACE_MONOPOLY__.setDrawPile("transmission", ["escape-thrusters"]),
		);
		await script(page, 0, 9, [1, 1]); // 9 + 2 → space 11 (Subspace Transmission)
		await page.getByTestId("roll-button").click();

		await expect(page.getByTestId("card-dialog")).toContainText("Escape Thrusters");
		await expect(page.getByTestId("card-keep-note")).toBeVisible();
		await page.getByTestId("card-dismiss-button").click();

		// The kept card shows up on the HUD...
		await expect(page.getByTestId("held-cards-badge")).toContainText("1 card");
		const held = await snapshot(page);
		expect(held.players[0].cards).toContain("escape-thrusters");

		// ...and plays for a free Black Hole escape on the next turn.
		await page.getByTestId("end-turn-button").click(); // → P1
		await page.evaluate(() => {
			window.__SPACE_MONOPOLY__.teleport(0, 14);
			const state = window.__SPACE_MONOPOLY__.getState();
			state.players[0].inBlackHole = true;
		});
		await script(page, 1, 0, [1, 2]);
		await page.getByTestId("roll-button").click();
		await page.getByTestId("pass-button").click();
		await page.getByTestId("end-turn-button").click();

		await expect(page.getByTestId("use-thrusters-button")).toBeVisible();
		await page.getByTestId("use-thrusters-button").click();
		await expect(page.getByTestId("active-credits")).toHaveText("1500¢"); // free escape
		const freed = await snapshot(page);
		expect(freed.players[0].cards).not.toContain("escape-thrusters");

		expect(errors).toEqual([]);
	});

	test("Hostile Takeover offers a 2× buyout of an un-upgraded enemy planet", async ({ page }) => {
		const { errors } = await loadGame(page);

		await launchFromSetup(page);
		await page.getByTestId("toggle-hostileTakeover").click();
		await page.getByTestId("launch-button").click();

		// P1 owns Mars (100¢); P0 rolls onto it → 200¢ takeover offer.
		await page.evaluate(() =>
			window.__SPACE_MONOPOLY__.setOwnership(1, 5, {
				mortgaged: false,
				outposts: 0,
				starbase: false,
			}),
		);
		await script(page, 0, 0, [2, 3]);
		await page.getByTestId("roll-button").click();

		const dialog = page.getByTestId("takeover-dialog");
		await expect(dialog).toBeVisible();
		await expect(dialog).toContainText("Player 2");
		await expect(dialog).toContainText("200¢");
		await expect(page.getByTestId("active-credits")).toHaveText("1500¢"); // not charged yet

		await page.getByTestId("takeover-button").click();
		await expect(dialog).toHaveCount(0);
		await expect(page.getByTestId("active-credits")).toHaveText("1300¢");
		const tile = page.locator('[data-space-index="5"]');
		await expect(tile).toHaveAttribute("data-owner", "0");

		const state = await snapshot(page);
		expect(state.players[0].credits).toBe(1300);
		expect(state.players[1].credits).toBe(1700);

		expect(errors).toEqual([]);
	});

	test("Turn Limit ends the match after 20 rounds with the richest commander", async ({ page }) => {
		const { errors } = await loadGame(page);

		await launchFromSetup(page);
		await page.getByTestId("toggle-turnLimit").click();
		await page.getByTestId("launch-button").click();

		// Turn limit is visible in the HUD and badges.
		await expect(page.getByTestId("hud-status")).toContainText("/20");
		await expect(page.getByTestId("speed-modifier-badges")).toContainText("Turn Limit");

		// Jump to the final round: P0 holds the wealthier portfolio.
		await page.evaluate(() => {
			window.__SPACE_MONOPOLY__.setTurnNumber(20);
			window.__SPACE_MONOPOLY__.setOwnership(0, 5, null);
			window.__SPACE_MONOPOLY__.setCredits(0, 1800);
		});

		// P0 plays the final round turn, then P1 — the wrap ends the match.
		await script(page, 0, 20, [1, 1]); // 20 → 22 Pluto: buy offer lapses
		await page.getByTestId("roll-button").click();
		await page.getByTestId("pass-button").click();
		await page.getByTestId("end-turn-button").click();
		await script(page, 1, 0, [1, 2]);
		await page.getByTestId("roll-button").click();
		await page.getByTestId("pass-button").click();
		await page.getByTestId("end-turn-button").click();

		const victory = page.getByTestId("victory-dialog");
		await expect(victory).toBeVisible();
		await expect(victory).toHaveAttribute("data-ending", "turn-limit");
		await expect(victory).toContainText("20-round limit");

		const state = await snapshot(page);
		expect(state.winner).toBe(0);
		expect(state.endingReason).toBe("turn-limit");

		expect(errors).toEqual([]);
	});

	test("hotseat turn handoff announces the incoming commander", async ({ page }) => {
		const { errors } = await loadGame(page);

		await script(page, 0, 0, [1, 2]); // neutral turn onto Andromeda
		await page.getByTestId("roll-button").click();
		await page.getByTestId("pass-button").click();

		await page.getByTestId("end-turn-button").click();
		const banner = page.getByTestId("turn-handoff");
		await expect(banner).toBeVisible();
		await expect(banner).toHaveAttribute("data-player", "1");
		await expect(banner).toContainText("Player 2");

		// The banner is non-intrusive: it fades out on its own.
		await expect(banner).toHaveCount(0, { timeout: 5_000 });

		expect(errors).toEqual([]);
	});

	test("setup screen can be cancelled without disturbing the running game", async ({ page }) => {
		const { errors } = await loadGame(page);

		const before = await snapshot(page);
		await page.getByTestId("open-setup-button").click();
		const dialog = page.getByTestId("new-game-setup-dialog");
		await expect(dialog).toBeVisible();
		await page.getByTestId("setup-count-4").click();
		await page.getByTestId("cancel-setup-button").click();
		await expect(dialog).toHaveCount(0);

		const after = await snapshot(page);
		expect(after.playerCount).toBe(before.playerCount);
		expect(after.players).toEqual(before.players);

		expect(errors).toEqual([]);
	});
});
