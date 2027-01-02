import { expect, type Page, test } from "@playwright/test";
import { getSpace } from "../../src/lib/engine/board";
import { rentFor } from "../../src/lib/engine/economy";
import { createGame } from "../../src/lib/engine/game";
import type {
	DiceRoll,
	GameState,
	Holding,
	PurchasableIndex,
	StructureTier,
} from "../../src/lib/engine/types";

test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		window.localStorage.setItem("space-monopoly.graphics", '"classic"');
	});
});

function watchErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

function give(
	state: GameState,
	index: PurchasableIndex,
	ownerId: number,
	tier: StructureTier = 0,
	mortgaged = false,
): GameState {
	const space = getSpace(index);
	const holding: Holding =
		space.kind === "property"
			? { status: "owned", ownerId, kind: "property", tier, mortgaged }
			: { status: "owned", ownerId, kind: "galaxy", mortgaged };
	return { ...state, holdings: { ...state.holdings, [index]: holding } };
}

function withCredits(state: GameState, id: number, credits: number): GameState {
	return {
		...state,
		players: state.players.map((player) => (player.id === id ? { ...player, credits } : player)),
	};
}

async function startMission(page: Page, rolls: readonly DiceRoll[]): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.evaluate((fixture) => {
		const api = window.__spaceMonopolyE2E;
		if (!api) throw new Error("E2E seam is not installed");
		api.queueDice(fixture);
	}, rolls);
	await page.getByRole("button", { name: "LAUNCH MISSION" }).click();
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

async function loadFixture(
	page: Page,
	state: GameState,
	rolls: readonly DiceRoll[],
): Promise<void> {
	await page.goto("/?e2e=1");
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	await page.evaluate(
		(fixture) => {
			const api = window.__spaceMonopolyE2E;
			if (!api) throw new Error("E2E seam is not installed");
			api.loadGame(fixture.state, fixture.rolls);
		},
		{ state, rolls },
	);
	await expect(page.locator("[data-game-screen]")).toBeVisible();
}

async function roll(page: Page): Promise<void> {
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(page.locator('[data-board="tactical"]')).toHaveAttribute(
		"data-choreography",
		"settled",
	);
}

async function endTurn(page: Page): Promise<void> {
	await page.getByRole("button", { name: "END TURN", exact: true }).click();
}

function recordDialogExit(
	page: Page,
): Promise<{ closedStates: number; dialogOut: boolean; exitDuration: string }> {
	return page.evaluate(
		() =>
			new Promise<{ closedStates: number; dialogOut: boolean; exitDuration: string }>((resolve) => {
				let closedStates = 0;
				let dialogOut = false;
				let exitDuration = "";
				const sample = () => {
					const element = document.querySelector("[data-action-dialog]");
					if (!element) {
						observer.disconnect();
						resolve({ closedStates, dialogOut, exitDuration });
						return;
					}
					if (element.getAttribute("data-state") === "closed") {
						closedStates += 1;
						exitDuration = getComputedStyle(element).animationDuration;
					}
					if (getComputedStyle(element).animationName.includes("dialog-out")) {
						dialogOut = true;
					}
				};
				const observer = new MutationObserver(sample);
				observer.observe(document.body, {
					attributes: true,
					childList: true,
					subtree: true,
					attributeFilter: ["data-state", "class", "style"],
				});
				sample();
			}),
	);
}

test("Buy transfers ownership and a later landing pays rent into Mission Dispatch", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [
		[1, 1],
		[1, 1],
	]);
	await roll(page);
	await expect(page.locator(".arrival-ring")).toHaveCount(0);
	const dialog = page.locator('[data-action-dialog][data-resolution="purchase"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: /BUY FOR 60 CR/ }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('article[data-space="2"]')).toHaveAttribute("data-owner", "0");
	await expect(page.locator(".credit-readout strong")).toHaveText("1,440");
	await expect(page.locator(".dispatch-list")).toContainText("acquired Venus");
	await endTurn(page);
	await roll(page);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,496");
	await expect(page.locator(".dispatch-list")).toContainText("4 CR rent transferred to VANGUARD-1");
	expect(errors).toEqual([]);
});

test("Escape passes an optional purchase into an all-pass Orbital Auction", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await startMission(page, [[1, 1]]);
	await roll(page);
	const dialog = page.locator('[data-action-dialog][data-resolution="purchase"]');
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('article[data-space="2"]')).not.toHaveAttribute("data-owner", "0");
	await expect(page.locator(".dispatch-list")).toContainText("passed on Venus");
	const auction = page.locator('[data-action-dialog][data-resolution="auction"]');
	await expect(auction).toBeVisible();
	await auction
		.locator("[data-decision-handoff]")
		.getByRole("button", { name: "Dismiss turn handoff" })
		.click();
	await auction.getByRole("button", { name: "DROP OUT", exact: true }).click();
	await expect(auction).toHaveCount(0);
	await expect(page.locator('article[data-space="2"]')).not.toHaveAttribute("data-owner", "0");
	expect(errors).toEqual([]);
});

test("action dialogs wait for arrival and use depth motion only when allowed", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	await loadFixture(page, give(createGame(2), 2, 0), [[1, 1]]);
	const board = page.locator('[data-board="tactical"]');
	await page.getByRole("button", { name: "ROLL DICE", exact: true }).click();
	await expect(board).toHaveAttribute("data-choreography", "tumbling");
	await expect(page.locator("[data-action-dialog]")).toHaveCount(0);
	await expect(board).toHaveAttribute("data-choreography", "settled");
	await expect(page.locator(".arrival-ring")).toHaveCount(0);
	const dialog = page.locator('[data-action-dialog][data-resolution="upgrade"]');
	await expect(dialog).toBeVisible();
	const animation = await dialog.evaluate((element) => getComputedStyle(element).animationName);
	expect(animation).toContain("dialog-in");
	const exitObservation = recordDialogExit(page);
	await dialog.getByRole("button", { name: "SKIP", exact: true }).click();
	const exit = await exitObservation;
	expect(exit.closedStates).toBeGreaterThan(0);
	expect(exit.dialogOut).toBe(true);
	expect(exit.exitDuration).toBe("0.22s");
	await expect(dialog).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("landing upgrade builds a visible SVG Outpost and updates dispatch", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = give(createGame(2), 2, 0);
	state = give(state, 1, 0, 4);
	await loadFixture(page, state, [[1, 1]]);
	await roll(page);
	const dialog = page.locator('[data-action-dialog][data-resolution="upgrade"]');
	await expect(dialog).toBeVisible();
	await dialog.getByRole("button", { name: /BUILD OUTPOST/ }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator('article[data-space="2"] [data-structure="outpost"]')).toHaveAttribute(
		"data-tier",
		"1",
	);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,470");
	await expect(page.locator(".dispatch-list")).toContainText("Outpost 1 online at Venus");
	const mobileIssues = await page.evaluate(() => {
		if (innerWidth >= 640) return [];
		const issues: string[] = [];
		for (const tile of document.querySelectorAll("article.space-tile")) {
			const index = tile.getAttribute("data-space");
			const copy = tile.querySelector(".tile-copy");
			const readout = tile.querySelector(".tile-readout");
			const structure = tile.querySelector(".structure-layer");
			if (!copy || !readout) {
				issues.push(`${index}:missing-copy`);
				continue;
			}
			if (readout.scrollWidth > readout.clientWidth + 1) issues.push(`${index}:readout-x`);
			if (copy.scrollHeight > copy.clientHeight + 1) issues.push(`${index}:copy-y`);
			if (structure) {
				const readoutBox = readout.getBoundingClientRect();
				const structureBox = structure.getBoundingClientRect();
				const overlaps =
					readoutBox.left < structureBox.right &&
					readoutBox.right > structureBox.left &&
					readoutBox.top < structureBox.bottom &&
					readoutBox.bottom > structureBox.top;
				if (overlaps) issues.push(`${index}:structure-copy`);
				for (const svg of structure.querySelectorAll("svg")) {
					const box = svg.getBoundingClientRect();
					if (
						box.left < structureBox.left - 1 ||
						box.right > structureBox.right + 1 ||
						box.top < structureBox.top - 1 ||
						box.bottom > structureBox.bottom + 1
					) {
						issues.push(`${index}:structure-svg`);
					}
				}
			}
		}
		return issues;
	});
	expect(mobileIssues).toEqual([]);
	expect(errors).toEqual([]);
});

test("construction lock-in blocks the next action until it finishes", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	let state = give(createGame(2), 2, 0);
	state = {
		...state,
		players: state.players.map((player) => (player.id === 0 ? { ...player, position: 2 } : player)),
		phase: "upgrade",
		resolution: { kind: "upgrade", playerId: 0, space: 2 },
	};
	await loadFixture(page, state, []);
	const dialog = page.locator('[data-action-dialog][data-resolution="upgrade"]');
	await dialog.getByRole("button", { name: /BUILD OUTPOST/ }).click();
	const end = page.getByRole("button", { name: "END TURN", exact: true });
	const construction = page.locator(".space-effect.construction");
	await expect(construction).toBeVisible();
	await expect(end).toBeDisabled();
	await end.dispatchEvent("click");
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "end-turn");
	await expect(construction).toBeVisible();
	await expect(construction).toHaveCount(0);
	await expect(end).toBeEnabled();
	expect(errors).toEqual([]);
});

test("galaxy rent uses the owner's total galaxy count", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = createGame(2);
	state = {
		...state,
		players: state.players.map((player) => (player.id === 0 ? { ...player, position: 1 } : player)),
	};
	state = give(state, 3, 1);
	state = give(state, 10, 1);
	await loadFixture(page, state, [[1, 1]]);
	await roll(page);
	await expect(page.locator(".credit-readout strong")).toHaveText("1,450");
	await expect(page.locator(".dispatch-list")).toContainText("50 CR rent transferred to CASSINI-2");
	expect(errors).toEqual([]);
});

test("liquidation sells, mortgages, and pays the exact debt without partial transfer", async ({
	page,
}) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = withCredits(createGame(2), 0, 2);
	state = give(state, 2, 1);
	state = give(state, 1, 0, 1);
	state = give(state, 3, 0);
	await loadFixture(page, state, [[1, 1]]);
	await roll(page);
	const dialog = page.locator('[data-action-dialog][data-resolution="liquidation"]');
	await expect(dialog).toBeVisible();
	await expect(page.locator(".credit-readout strong")).toHaveText("2");
	await dialog
		.locator('[data-liquidation-space="1"]')
		.getByRole("button", { name: /SELL TIER/ })
		.click();
	await expect(page.locator(".credit-readout strong")).toHaveText("17");
	await dialog
		.locator('[data-liquidation-space="3"]')
		.getByRole("button", { name: /MORTGAGE/ })
		.click();
	await expect(page.locator(".credit-readout strong")).toHaveText("117");
	await expect(dialog).not.toContainText("DECLARE BANKRUPTCY");
	await dialog.getByRole("button", { name: "PAY 4 CR", exact: true }).click();
	await expect(dialog).toHaveCount(0);
	await expect(page.locator(".credit-readout strong")).toHaveText("113");
	await expect(page.locator(".dispatch-list")).toContainText("paid 4 CR");
	await expect(page.locator('article[data-space="3"]')).toHaveClass(/mortgaged/);
	expect(errors).toEqual([]);
});

test("retained liquidation controls cannot sell twice from one resolution", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = withCredits(createGame(2), 0, 0);
	state = give(state, 1, 0, 2);
	state = give(state, 2, 1);
	state = {
		...state,
		players: state.players.map((player) => (player.id === 0 ? { ...player, position: 2 } : player)),
		phase: "liquidation",
		resolution: {
			kind: "liquidation",
			debtorId: 0,
			creditorId: 1,
			space: 2,
			amount: rentFor(state.holdings, 2, state.round),
			reason: "rent",
		},
	};
	await loadFixture(page, state, []);
	const dialog = page.locator('[data-action-dialog][data-resolution="liquidation"]');
	await expect(dialog).toBeVisible();
	const sell = dialog
		.locator('[data-liquidation-space="1"]')
		.getByRole("button", { name: /SELL TIER/ });
	const retained = await sell.elementHandle();
	await sell.click();
	await expect(page.locator(".credit-readout strong")).toHaveText("15");
	await retained?.dispatchEvent("click");
	await expect(page.locator(".credit-readout strong")).toHaveText("15");
	expect(errors).toEqual([]);
});

test("bankruptcy releases assets and locks a non-dismissible Victory debrief", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "no-preference" });
	let state = withCredits(createGame(2), 0, 0);
	state = give(state, 2, 1);
	state = give(state, 1, 0);
	await loadFixture(page, state, [[1, 1]]);
	await roll(page);
	await page.getByRole("button", { name: "DECLARE BANKRUPTCY", exact: true }).click();
	await page.waitForFunction(() => {
		const element = document.querySelector('[data-action-dialog][data-resolution="victory"]');
		return element?.getAnimations().some((animation) => animation.playState === "running") ?? false;
	});
	const victory = page.locator('[data-action-dialog][data-resolution="victory"]');
	await expect(victory).toBeVisible();
	await expect(victory).toContainText("CASSINI-2");
	await expect(page.locator('article[data-space="1"]')).not.toHaveAttribute("data-owner", "0");
	await page.keyboard.press("Escape");
	await expect(victory).toBeVisible();
	await victory.getByRole("button", { name: "LAUNCH NEW MISSION" }).click();
	await expect(page.getByRole("heading", { name: /SPACE MONOPOLY/ })).toBeVisible();
	expect(errors).toEqual([]);
});

test("bankruptcy advances past an eliminated seat in a four-player fixture", async ({ page }) => {
	const errors = watchErrors(page);
	await page.emulateMedia({ reducedMotion: "reduce" });
	let state = createGame(4);
	state = withCredits(state, 0, 0);
	state = {
		...state,
		players: state.players.map((player) =>
			player.id === 1 ? { ...player, active: false, bankrupt: true } : player,
		),
	};
	state = give(state, 2, 2);
	state = give(state, 1, 0);
	await loadFixture(page, state, [[1, 1]]);
	await roll(page);
	await page.getByRole("button", { name: "DECLARE BANKRUPTCY", exact: true }).click();
	await expect(page.locator("[data-game-screen]")).toHaveAttribute("data-phase", "roll");
	await expect(page.locator(".commander-copy h2")).toHaveText("HELIOS-3");
	await expect(page.locator('[data-action-dialog][data-resolution="victory"]')).toHaveCount(0);
	expect(errors).toEqual([]);
});
