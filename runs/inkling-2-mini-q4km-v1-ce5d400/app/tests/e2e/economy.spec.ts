import { expect, type Page, test } from "@playwright/test";

/**
 * Milestone 2 — economy flow: buy → rent transfer → upgrade → activity log.
 *
 * The entire sequence is deterministic (forced dice) and mirrors a real
 * hotseat game: the players traverse the board, buying and passing, until
 * Player 1 lands back on their own Venus and builds an Outpost.
 *
 * The flow was re-derived for the Milestone 3 engine: the board has four card
 * spaces, so the rolls below are chosen to land only on normal/corner spaces.
 */

const SETUP_SHUFFLE_VALUES = Array(30).fill(0.5);

const dieValue = (die: number) => (die - 1) / 6 + 0.01;

/** Force the next `Math.random()` calls to return the given die values. */
const forceDice = (page: Page, pairs: [number, number][]) =>
	page.addInitScript(
		(values) => {
			let i = 0;
			window.Math.random = () => values[i++ % values.length];
		},
		[...SETUP_SHUFFLE_VALUES, ...pairs.flatMap(([d1, d2]) => [dieValue(d1), dieValue(d2)])],
	);

/** The exact dice sequence of the flow (in roll order). */
const DICE: [number, number][] = [
	[1, 1], // P1: → 2 (Venus) — buy
	[1, 1], // P2: → 2 (Venus) — rent 6
	[1, 2], // P1: → 5 (Mars)
	[1, 2], // P2: → 5 (Mars)
	[1, 2], // P1: → 8 (Ceres)
	[1, 2], // P2: → 8 (Ceres)
	[1, 1], // P1: → 10 (Whirlpool)
	[1, 1], // P2: → 10 (Whirlpool)
	[1, 2], // P1: → 13 (Europa)
	[1, 2], // P2: → 13 (Europa)
	[1, 2], // P1: → 16 (Titan)
	[1, 2], // P2: → 16 (Titan)
	[2, 1], // P1: → 19 (Uranus)
	[2, 1], // P2: → 19 (Uranus)
	[1, 2], // P1: → 22 (Pluto)
	[1, 2], // P2: → 22 (Pluto)
	[1, 1], // P1: → 24 (Triangulum)
	[1, 1], // P2: → 24 (Triangulum)
	[3, 3], // P1: → 2 (Venus) — upgrade! (passes Earth → +200 Mission Grant)
];

/** Resolve any modal that appears after a roll (pass, skip, or build). */
const resolveDialogs = async (page: Page, opts?: { allowBuild?: boolean }) => {
	const union = page
		.getByTestId("pass-property-button")
		.or(page.getByTestId("build-upgrade-button"))
		.or(page.getByTestId("bankrupt-button"));

	// Wait for the modal (or confirm none appears) before resolving.
	await union
		.first()
		.waitFor({ state: "visible", timeout: 1200 })
		.catch(() => {});

	if (
		await page
			.getByTestId("bankrupt-button")
			.isVisible()
			.catch(() => false)
	) {
		throw new Error("Unexpected liquidation dialog in economy flow");
	}
	if (
		await page
			.getByTestId("pass-property-button")
			.isVisible()
			.catch(() => false)
	) {
		await page.getByTestId("pass-property-button").click();
		return;
	}
	if (
		await page
			.getByTestId("build-upgrade-button")
			.isVisible()
			.catch(() => false)
	) {
		if (opts?.allowBuild) return;
		await page.getByTestId("skip-upgrade-button").click();
		return;
	}
	if (
		await page
			.getByTestId("victory-dialog")
			.isVisible()
			.catch(() => false)
	) {
		throw new Error("Unexpected victory dialog in economy flow");
	}
};

/** One full turn: roll, resolve dialogs, end turn. */
const playTurn = async (page: Page, opts?: { allowBuild?: boolean }) => {
	await page.getByTestId("roll-dice-button").click();
	await resolveDialogs(page, opts);
	await page.getByTestId("end-turn-button").click();
};

test.describe("Milestone 2 economy flow", () => {
	test.describe.configure({ mode: "serial" });
	test("buy → rent → upgrade → activity log", async ({ page }) => {
		const errors: string[] = [];
		page.on("pageerror", (err) => errors.push(err.message));
		page.on("console", (msg) => {
			if (msg.type() === "error") errors.push(msg.text());
		});

		await forceDice(page, DICE);

		await page.goto("/");
		const strip = page.getByTestId("player-strip");

		// Turn 1: Player 1 lands on Venus (space 2) and buys it.
		await page.getByTestId("roll-dice-button").click();
		await expect(page.getByTestId("buy-property-button")).toBeVisible();
		await page.getByTestId("buy-property-button").click();
		await expect(page.locator("[data-space='2'] [data-owner-badge='1']")).toBeVisible();
		await expect(strip).toContainText("880 CR");

		// End Player 1's turn and let Player 2 hit Venus → rent transferred.
		await page.getByTestId("end-turn-button").click();

		// Turn 2: Player 2 lands on Venus — auto rent pay, no dialog.
		await page.getByTestId("roll-dice-button").click();
		await expect(page.getByTestId("pass-property-button")).toHaveCount(0);
		await expect(strip).toContainText("886 CR"); // 880 + 6 rent
		await page.getByTestId("end-turn-button").click();

		// Turns 3–18: everyone passes or lands on inert spaces; Player 1 ends
		// back on Venus for the upgrade test.
		for (let i = 2; i < DICE.length - 1; i++) {
			await playTurn(page);
		}

		// Final turn: Player 1 lands back on Venus (space 2) and builds an Outpost.
		await page.getByTestId("roll-dice-button").click();
		const buildButton = page.getByTestId("build-upgrade-button");
		await expect(buildButton).toBeVisible();
		await expect(buildButton).toContainText("60 CR");

		// The log shows the buy and rent events from the earlier turns.
		await expect(page.getByTestId("activity-log")).toContainText("purchased Venus");
		await expect(page.getByTestId("activity-log")).toContainText("paid 6 CR rent to Player 1");

		// Build the Outpost.
		await buildButton.click();
		await expect(page.getByTestId("build-upgrade-button")).toHaveCount(0);
		await expect(strip).toContainText("1026 CR");
		await expect(page.getByTestId("tile-upgrades-2")).toBeVisible();
		await expect(page.getByTestId("activity-log")).toContainText("built Outpost 1 on Venus");

		expect(errors).toEqual([]);
	});
});
