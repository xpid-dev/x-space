import { expect, type Page, test } from "@playwright/test";

const SAVE_KEY = "space-monopoly:save:v1";
const MUTE_KEY = "space-monopoly:mute:v1";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function startGame(page: Page, playerCount: 2 | 3 | 4 = 2) {
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId(`player-count-${playerCount}`).click();
	await page.getByTestId("start-game").click();
	const board = page.getByTestId("board");
	await expect(board).toBeVisible();
	await expect(board).toHaveAttribute("data-player-count", String(playerCount));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function queueDice(page: Page, rolls: [number, number][]) {
	await page.evaluate((queued) => {
		window.__spaceTest?.queueDice(queued);
	}, rolls);
}

async function rollAndSettle(page: Page) {
	const board = page.getByTestId("board");
	const before = Number(await board.getAttribute("data-settled-serial"));
	await page.getByTestId("roll-button").click();
	await expect(board).toHaveAttribute("data-settled-serial", String(before + 1));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function setHolding(
	page: Page,
	spaceIndex: number,
	ownerId: number | null,
	upgrades = 0,
	mortgaged = false,
) {
	await page.evaluate(
		([space, owner, tier, lien]) => {
			window.__spaceTest?.setHolding(space, owner, tier, lien);
		},
		[spaceIndex, ownerId, upgrades, mortgaged] as const,
	);
}

test("auto-save offers Resume with the exact board state and Start New clears it", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	// Buy Mars, then hand the turn to Player 2 so the saved turn is non-initial.
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await page.getByTestId("buy-button").click();
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");
	await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,400");

	const stored = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
	expect(stored).not.toBeNull();
	expect(JSON.parse(stored ?? "{}").version).toBe(1);

	await page.reload();
	const resume = page.getByTestId("resume-prompt");
	await expect(resume).toBeVisible();
	await expect(resume).toContainText("Mission in Progress");
	await expect(page.getByTestId("resume-pilot-0")).toContainText("Mars");
	await expect(page.getByTestId("resume-pilot-0")).toContainText("1 asset");
	await expect(page.getByTestId("resume-pilot-0")).toContainText("1,400 CR");
	await expect(page.getByTestId("resume-pilot-1")).toContainText("AT THE HELM");
	await expect(resume).toContainText("LAST TRANSMISSION");

	await page.getByTestId("resume-game-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,400");
	await expect(page.getByTestId("mission-log")).toContainText("bought Mars for 100 CR");

	// Resumed state is live and payable: Player 2 lands on Mars and pays rent.
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await expect(page.getByTestId("credits-p1")).toHaveText("1,490");
	await expect(page.getByTestId("roster-credits-p0")).toHaveText("1,410");
	await expect(page.getByTestId("mission-log")).toContainText(
		"Player 2 landed on Mars, paid 10 CR to Player 1",
	);

	// A fresh save on reload can be discarded for a clean setup screen.
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await page.getByTestId("start-new-game-button").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();

	await page.reload();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("resume restores a pending buy prompt from the saved GameState", async ({ page }) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await expect(page.getByTestId("buy-dialog")).toBeVisible();

	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toContainText("Mars is unclaimed");
	await page.getByTestId("resume-game-button").click();

	const buyDialog = page.getByTestId("buy-dialog");
	await expect(buyDialog).toBeVisible();
	await expect(buyDialog).toContainText("Mars");
	await page.getByTestId("buy-button").click();
	await expect(buyDialog).toHaveCount(0);
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("credits-p0")).toHaveText("1,400");
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	expect(errors).toEqual([]);
});

test("corrupt or incompatible saves reset gracefully to setup", async ({ page }) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	await page.evaluate((key) => localStorage.setItem(key, "{not valid json"), SAVE_KEY);
	await page.reload();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();

	// A future schema version is incompatible and must be removed just as cleanly.
	await startGame(page, 2);
	await page.evaluate((key) => {
		const parsed = JSON.parse(localStorage.getItem(key) ?? "{}");
		parsed.version = 99;
		localStorage.setItem(key, JSON.stringify(parsed));
	}, SAVE_KEY);
	await page.reload();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await expect(page.getByTestId("resume-prompt")).toHaveCount(0);
	expect(await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY)).toBeNull();
	expect(errors).toEqual([]);
});

test("Property Inspector shows rent table, upgrade cost, owner, and escalation without spending a turn", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	// Mars has 1 Outpost, Player 1 owns the Red Frontier pair, round 7 => ×4 rent.
	await setHolding(page, 5, 0, 1);
	await setHolding(page, 6, 0, 0);
	await page.evaluate(() => window.__spaceTest?.setRound(7));
	await expect(page.getByTestId("escalation-chip")).toContainText("RENT ×4");

	await page.getByTestId("tile-5").click();
	const inspector = page.getByTestId("property-inspector");
	await expect(inspector).toBeVisible();
	await expect(page.getByTestId("inspector-name")).toHaveText("Mars");
	await expect(page.getByTestId("inspector-owner")).toHaveText("Player 1");
	await expect(page.getByTestId("inspector-upgrade-cost")).toContainText("50 CR");
	await expect(page.getByTestId("inspector-live-rent")).toContainText("320 CR");
	await expect(page.getByTestId("inspector-escalation")).toContainText("×4");
	const rentTable = page.getByTestId("inspector-rent-table");
	await expect(rentTable).toContainText("FULL RENT TABLE");
	await expect(rentTable).toContainText("Undeveloped");
	await expect(rentTable).toContainText("Outpost 1/3");
	await expect(rentTable).toContainText("Starbase");
	await expect(page.getByTestId("inspector-rent-row-0")).toContainText("20 CR");
	await expect(page.getByTestId("inspector-rent-row-1")).toContainText("80 CR");
	await expect(page.getByTestId("inspector-rent-row-1")).toContainText("CURRENT");
	await expect(page.locator(".inspector-owner-card")).toContainText("SYSTEM BONUS ×2");

	// Opening and closing the inspector leaves the active turn and credits untouched.
	await page.getByTestId("inspector-close-button").click();
	await expect(inspector).toHaveCount(0);
	await expect(page.getByTestId("active-player")).toHaveText("Player 1");
	await expect(page.getByTestId("credits-p0")).toHaveText("1,500");
	await expect(page.getByTestId("roll-button")).toBeEnabled();
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");

	// Unowned planet.
	await page.getByTestId("tile-1").click();
	await expect(inspector).toBeVisible();
	await expect(page.getByTestId("inspector-name")).toHaveText("Mercury");
	await expect(page.getByTestId("inspector-owner")).toHaveText("Unclaimed");
	await expect(page.getByTestId("inspector-upgrade-cost")).toContainText("30 CR");
	await page.keyboard.press("Escape");
	await expect(inspector).toHaveCount(0);

	// Special non-ownable Earth sector.
	await page.getByTestId("tile-0").click();
	await expect(inspector).toBeVisible();
	await expect(page.getByTestId("inspector-name")).toHaveText("Earth");
	await expect(page.getByTestId("inspector-owner")).toHaveText("None");
	await expect(page.getByTestId("inspector-upgrade-cost")).toHaveText("Not upgradeable");
	await expect(inspector).toContainText("Mission Grant");
	await page.getByTestId("inspector-done-button").click();
	await expect(inspector).toHaveCount(0);
	await expect(page.getByTestId("roll-button")).toBeEnabled();

	// Escalation is documented in the Help handbook too.
	await page.getByTestId("open-help-hud").click();
	const help = page.getByTestId("help-dialog");
	await expect(help).toBeVisible();
	await expect(help).toContainText("Relay Escalation");
	await page.getByTestId("help-tab-modifiers").click();
	await expect(page.getByTestId("help-panel-modifiers")).toContainText("Relay Escalation");
	await page.getByTestId("help-close-button").click();
	await expect(help).toHaveCount(0);

	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth,
	);
	expect(overflow).toBeLessThanOrEqual(1);
	expect(errors).toEqual([]);
});

test("Mute toggle lives in the header and persists across screens and reloads", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	const toggle = page.getByTestId("mute-toggle");
	await expect(toggle).toBeVisible();
	await expect(toggle).toHaveAttribute("data-muted", "false");
	await expect(toggle).toHaveAttribute("aria-pressed", "false");

	await toggle.click();
	await expect(toggle).toHaveAttribute("data-muted", "true");
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await expect(toggle).toContainText("UNMUTE");
	expect(await page.evaluate((key) => localStorage.getItem(key), MUTE_KEY)).toBe("1");

	await startGame(page, 2);
	const boardToggle = page.getByTestId("mute-toggle");
	await expect(boardToggle).toBeVisible();
	await expect(boardToggle).toHaveAttribute("data-muted", "true");

	await boardToggle.click();
	await expect(boardToggle).toHaveAttribute("data-muted", "false");
	await expect(boardToggle).toHaveAttribute("aria-pressed", "false");
	await expect(boardToggle).toContainText("MUTE");
	expect(await page.evaluate((key) => localStorage.getItem(key), MUTE_KEY)).toBe("0");

	// Reload shows the resume prompt; mute preference remains unmuted in the header.
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("data-muted", "false");

	await page.getByTestId("mute-toggle").click();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("data-muted", "true");
	await page.reload();
	await expect(page.getByTestId("resume-prompt")).toBeVisible();
	await expect(page.getByTestId("mute-toggle")).toHaveAttribute("data-muted", "true");
	expect(errors).toEqual([]);
});
