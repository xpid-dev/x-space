import { expect, type Page, test } from "@playwright/test";

async function collectErrors(page: Page): Promise<string[]> {
	const errors: string[] = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") errors.push(message.text());
	});
	return errors;
}

async function queueDice(page: Page, rolls: [number, number][]) {
	await page.evaluate((queued) => {
		window.__spaceTest?.queueDice(queued);
	}, rolls);
}

async function setPosition(page: Page, playerIndex: number, spaceIndex: number) {
	await page.evaluate(
		([player, space]) => {
			window.__spaceTest?.setPlayerPosition(player, space);
		},
		[playerIndex, spaceIndex] as const,
	);
}

async function setCredits(page: Page, playerIndex: number, credits: number) {
	await page.evaluate(
		([player, amount]) => {
			window.__spaceTest?.setPlayerCredits(player, amount);
		},
		[playerIndex, credits] as const,
	);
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

async function stackDeck(
	page: Page,
	deck: "cosmic-anomaly" | "subspace-transmission",
	cardIds: string[],
) {
	await page.evaluate(
		([deckId, ids]) => {
			window.__spaceTest?.stackDeck(
				deckId as "cosmic-anomaly" | "subspace-transmission",
				ids as never,
			);
		},
		[deck, cardIds] as const,
	);
}

async function setRound(page: Page, round: number) {
	await page.evaluate((nextRound) => {
		window.__spaceTest?.setRound(nextRound);
	}, round);
}

async function rollAndSettle(page: Page) {
	const board = page.getByTestId("board");
	const before = Number(await board.getAttribute("data-settled-serial"));
	await page.getByTestId("roll-button").click();
	await expect(board).toHaveAttribute("data-settled-serial", String(before + 1));
	await expect(board).toHaveAttribute("data-settled", "true");
}

async function expectTokenAt(page: Page, playerIndex: number, spaceIndex: number) {
	const token = page.getByTestId(`token-p${playerIndex}`);
	await expect(token).toBeVisible();
	await expect(token).toHaveAttribute("data-space", String(spaceIndex));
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

test("setup customizes pilots and modifiers, and Help opens from setup and HUD", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();

	await page.getByTestId("open-help-setup").click();
	const help = page.getByTestId("help-dialog");
	await expect(help).toBeVisible();
	await expect(help).toContainText("last solvent pilot");
	await page.getByTestId("help-tab-cards").click();
	await expect(page.getByTestId("help-panel-cards")).toContainText("Cosmic Anomaly");
	await expect(page.getByTestId("help-panel-cards")).toContainText("Subspace Transmission");
	await expect(page.getByTestId("help-panel-cards")).toContainText("Escape Thrusters");
	await page.getByTestId("help-tab-modifiers").click();
	await expect(page.getByTestId("help-panel-modifiers")).toContainText("Quick Start");
	await expect(page.getByTestId("help-panel-modifiers")).toContainText("Turn Limit");
	await expect(page.getByTestId("help-panel-modifiers")).toContainText("Hostile Takeover");
	await page.getByTestId("help-done-button").click();
	await expect(help).toHaveCount(0);

	await page.getByTestId("player-count-2").click();
	await page.getByTestId("pilot-name-0").fill("Nova");
	await page.getByTestId("pilot-name-1").fill("Orion");
	await page.getByTestId("pilot-0-color-2").click();
	await page.getByTestId("pilot-0-icon-satellite").click();
	await expect(page.getByTestId("setup-pilot-0")).toContainText("Solar Amber · Satellite");
	const previewToken = page.locator('[data-testid="setup-pilot-0"] .ship-token');
	await expect(previewToken).toHaveAttribute("data-color", "2");
	await expect(previewToken).toHaveAttribute("data-icon", "satellite");

	await page.getByTestId("modifier-quick-start").click();
	await expect(page.getByTestId("modifier-quick-start")).toHaveAttribute("aria-pressed", "true");
	await page.getByTestId("modifier-turn-limit").click();
	await expect(page.getByTestId("modifier-turn-limit")).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByTestId("modifier-hostile-takeover")).toHaveAttribute(
		"aria-pressed",
		"false",
	);

	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await expect(page.getByTestId("active-player")).toHaveText("Nova");
	await expect(page.locator(".roster-name")).toHaveText(["Nova", "Orion"]);
	await expect(page.getByTestId("active-modifiers")).toContainText("QUICK START");
	await expect(page.getByTestId("active-modifiers")).toContainText("TURN LIMIT 20");
	await expect(page.getByTestId("mission-log")).toContainText("Quick Start — Nova received");

	const state = await page.evaluate(() => {
		const snapshot = window.__spaceTest?.getState();
		if (!snapshot) return null;
		return {
			players: snapshot.players.map((player) => ({
				name: player.name,
				colorIndex: player.colorIndex,
				shipIcon: player.shipIcon,
			})),
			modifiers: snapshot.modifiers,
			holdings: snapshot.holdings
				.map((holding, spaceIndex) => ({ ...holding, spaceIndex }))
				.filter((holding) => holding.ownerId !== null),
		};
	});
	expect(state?.players[0]).toEqual({ name: "Nova", colorIndex: 2, shipIcon: "satellite" });
	expect(state?.players[1]?.name).toBe("Orion");
	expect(state?.modifiers).toEqual({
		quickStart: true,
		turnLimit: true,
		hostileTakeover: false,
	});
	expect(state?.holdings).toHaveLength(4);
	expect(state?.holdings.filter((holding) => holding.ownerId === 0)).toHaveLength(2);
	expect(state?.holdings.filter((holding) => holding.ownerId === 1)).toHaveLength(2);

	await page.getByTestId("open-help-hud").click();
	await expect(help).toBeVisible();
	await page.getByTestId("help-tab-board").click();
	await expect(page.getByTestId("help-panel-board")).toContainText("Wormhole Alpha");
	await expect(page.getByTestId("help-panel-board")).toContainText("28-Sector Relay");
	await page.getByTestId("help-close-button").click();
	await expect(help).toHaveCount(0);
	await expect(page.getByTestId("active-player")).toHaveText("Nova");
	await expect(page.getByTestId("roll-button")).toBeEnabled();
	expect(errors).toEqual([]);
});

test("card dialog presents Cosmic Anomaly, applies effects, and reshuffles the discard pile", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);

	await stackDeck(page, "cosmic-anomaly", ["cosmic-quantum-rift", "cosmic-ion-storm"]);

	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);

	const cardDialog = page.getByTestId("card-dialog");
	await expect(cardDialog).toBeVisible();
	await expect(page.getByTestId("card-title")).toHaveText("Quantum Rift");
	await expect(page.getByTestId("card-outcome")).toContainText("Teleported to Earth");
	await expect(page.getByTestId("card-delta")).toHaveText("+200 CR");
	await expect(page.getByTestId("card-dialog")).toContainText("COSMIC ANOMALY");
	await expectTokenAt(page, 0, 0);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,700");
	const transitionDuration = await cardDialog.evaluate(
		(node) => getComputedStyle(node).transitionDuration,
	);
	expect(transitionDuration.split(",").some((value) => Number.parseFloat(value) > 0)).toBe(true);
	await expect(page.getByTestId("end-turn-button")).toBeDisabled();

	await page.getByTestId("card-continue-button").click();
	await expect(cardDialog).toHaveCount(0);
	await expect(page.getByTestId("end-turn-button")).toBeEnabled();
	await expect(page.getByTestId("mission-log")).toContainText("Player 1 drew Quantum Rift");

	await page.getByTestId("end-turn-button").click();
	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);
	await expect(cardDialog).toBeVisible();
	await expect(page.getByTestId("card-title")).toHaveText("Ion Storm");
	await expect(page.getByTestId("card-delta")).toHaveText("−60 CR");
	await expect(page.getByTestId("credits-p1")).toHaveText("1,440");
	await page.getByTestId("card-continue-button").click();
	await expect(cardDialog).toHaveCount(0);

	await page.getByTestId("end-turn-button").click();
	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);
	await expect(cardDialog).toBeVisible();
	await expect(page.locator(".flag--reshuffle")).toContainText("RESHUFFLED");
	const reshuffleState = await page.evaluate(() => {
		const snapshot = window.__spaceTest?.getState();
		return snapshot?.pendingCard
			? {
					reshuffled: snapshot.pendingCard.reshuffled,
					deckRemaining: snapshot.pendingCard.deckRemaining,
				}
			: null;
	});
	expect(reshuffleState).toEqual({ reshuffled: true, deckRemaining: 1 });
	await page.getByTestId("card-continue-button").click();
	await expect(cardDialog).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("card dialog opens before the follow-up purchase prompt from a movement card", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);
	await stackDeck(page, "cosmic-anomaly", ["cosmic-hyperjump"]);

	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);

	const cardDialog = page.getByTestId("card-dialog");
	const buyDialog = page.getByTestId("buy-dialog");
	await expect(cardDialog).toBeVisible();
	await expect(page.getByTestId("card-title")).toHaveText("Hyperjump");
	await expect(cardDialog).toContainText("purchase decision follows");
	await expect(buyDialog).toHaveCount(0);
	await expectTokenAt(page, 0, 27);

	await page.getByTestId("card-continue-button").click();
	await expect(cardDialog).toHaveCount(0);
	await expect(buyDialog).toBeVisible();
	await expect(buyDialog).toContainText("The Moon");
	await expect(page.getByTestId("buy-price")).toContainText("CR");
	await page.getByTestId("pass-button").click();
	await expect(buyDialog).toHaveCount(0);
	expect(errors).toEqual([]);
});

test("Subspace Escape Thrusters are kept in cargo and spent to leave the Black Hole free", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await startGame(page, 2);
	await stackDeck(page, "subspace-transmission", ["subspace-thrusters-a", "subspace-relay-beacon"]);

	await setPosition(page, 0, 8);
	await queueDice(page, [[1, 2]]);
	await rollAndSettle(page);

	const cardDialog = page.getByTestId("card-dialog");
	await expect(cardDialog).toBeVisible();
	await expect(page.getByTestId("card-title")).toHaveText("Escape Thrusters");
	await expect(page.locator(".flag--kept")).toContainText("KEPT IN CARGO");
	await expect(page.getByTestId("card-continue-button")).toContainText("Stow in Cargo");
	await page.getByTestId("card-continue-button").click();
	await expect(cardDialog).toHaveCount(0);

	const afterKeep = await page.evaluate(() => {
		const snapshot = window.__spaceTest?.getState();
		return snapshot
			? {
					kept: snapshot.players[0]?.keptCards,
					discard: snapshot.decks["subspace-transmission"].discard,
				}
			: null;
	});
	expect(afterKeep).toEqual({ kept: ["subspace-thrusters-a"], discard: [] });

	// Roll into the Black Hole on the same turn, then hand off to Player 2 and back.
	await setPosition(page, 0, 10);
	await queueDice(page, [[1, 3]]);
	await rollAndSettle(page);
	await expect(page.getByTestId("trap-alert")).toBeVisible();
	await page.getByTestId("end-turn-button").click();
	await queueDice(page, [[3, 4]]);
	await rollAndSettle(page);
	await page.getByTestId("end-turn-button").click();

	await expect(page.getByTestId("active-player")).toHaveText("Player 1");
	await expect(page.getByTestId("trap-alert")).toBeVisible();
	await expect(page.getByTestId("use-thruster-button")).toBeEnabled();
	await page.getByTestId("use-thruster-button").click();

	await expect(page.getByTestId("trap-alert")).toHaveCount(0);
	await expect(page.getByTestId("use-thruster-button")).toHaveCount(0);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,500");
	await expect(page.getByTestId("mission-log")).toContainText("spent Escape Thrusters");
	await expect(page.getByTestId("roll-button")).toBeEnabled();
	const spentState = await page.evaluate(() => {
		const snapshot = window.__spaceTest?.getState();
		return snapshot
			? {
					inBlackHole: snapshot.players[0]?.inBlackHole,
					kept: snapshot.players[0]?.keptCards,
					discard: snapshot.decks["subspace-transmission"].discard,
				}
			: null;
	});
	expect(spentState).toEqual({
		inBlackHole: false,
		kept: [],
		discard: ["subspace-thrusters-a"],
	});
	expect(errors).toEqual([]);
});

test("Hostile Takeover buys an undeveloped opponent planet at 2× or charges normal rent on decline", async ({
	page,
}) => {
	const errors = await collectErrors(page);

	await page.goto("/");
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("player-count-2").click();
	await page.getByTestId("modifier-hostile-takeover").click();
	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await expect(page.getByTestId("active-modifiers")).toContainText("HOSTILE TAKEOVER");

	await setHolding(page, 5, 1, 0);
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);

	const takeover = page.getByTestId("takeover-dialog");
	await expect(takeover).toBeVisible();
	await expect(takeover).toContainText("HOSTILE TAKEOVER PROTOCOL");
	await expect(takeover).toContainText("Mars");
	await expect(page.getByTestId("takeover-price")).toHaveText("200 CR");
	const transitionDuration = await takeover.evaluate(
		(node) => getComputedStyle(node).transitionDuration,
	);
	expect(transitionDuration.split(",").some((value) => Number.parseFloat(value) > 0)).toBe(true);

	await page.getByTestId("takeover-buy-button").click();
	await expect(takeover).toHaveCount(0);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,300");
	await expect(page.getByTestId("roster-credits-p1")).toHaveText("1,700");
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "0");
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-upgrades", "0");
	await expect(page.getByTestId("mission-log")).toContainText(
		"bought Mars from Player 2 for 200 CR (Hostile Takeover)",
	);

	// Fresh match: the auto-save from the first match is available; start a new game.
	await page.goto("/");
	await page.getByTestId("start-new-game-button").click();
	await expect(page.getByTestId("setup-screen")).toBeVisible();
	await page.getByTestId("player-count-2").click();
	await page.getByTestId("modifier-hostile-takeover").click();
	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");
	await setHolding(page, 5, 1, 0);
	await queueDice(page, [[2, 3]]);
	await rollAndSettle(page);
	await expect(takeover).toBeVisible();
	await page.getByTestId("takeover-pass-button").click();
	await expect(takeover).toHaveCount(0);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,490");
	await expect(page.getByTestId("tile-5")).toHaveAttribute("data-owner", "1");
	await expect(page.getByTestId("mission-log")).toContainText(
		"declined the takeover of Mars and paid 10 CR rent",
	);
	expect(errors).toEqual([]);
});

test("Turn Limit ends after round 20 by net worth and turn handoff announces each pilot", async ({
	page,
}) => {
	const errors = await collectErrors(page);
	await page.goto("/");
	await page.getByTestId("player-count-2").click();
	await page.getByTestId("modifier-turn-limit").click();
	await page.getByTestId("start-game").click();
	await expect(page.getByTestId("board")).toHaveAttribute("data-settled", "true");

	const banner = page.getByTestId("turn-banner");
	await expect(banner).toBeVisible();
	await expect(banner).toHaveAttribute("data-visible", "true");
	await expect(banner).toContainText("Player 1's turn");
	await expect(page.locator(".hud-eyebrow").first()).toContainText("ROUND 01 / 20");

	await setRound(page, 20);
	await setCredits(page, 0, 1000);
	await setCredits(page, 1, 1200);
	await setHolding(page, 5, 0, 1);
	await queueDice(page, [[3, 4]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 0, 21);
	await expect(page.getByTestId("credits-p0")).toHaveText("1,000");

	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("active-player")).toHaveText("Player 2");
	await expect(banner).toHaveAttribute("data-player", "1");
	await expect(banner).toHaveAttribute("data-visible", "true");
	await expect(banner).toContainText("Player 2's turn");
	await expect(page.locator(".hud-eyebrow").first()).toContainText("ROUND 20 / 20");

	await queueDice(page, [[3, 4]]);
	await rollAndSettle(page);
	await expectTokenAt(page, 1, 21);
	await page.getByTestId("end-turn-button").click();

	const victory = page.getByTestId("victory-dialog");
	await expect(victory).toBeVisible();
	await expect(victory).toContainText("TURN LIMIT REACHED");
	await expect(page.getByTestId("victory-winner")).toHaveText("Player 2");
	await expect(victory).toContainText("Net Worth".toUpperCase());
	await expect(page.getByTestId("mission-log")).toContainText("Turn limit reached");
	expect(errors).toEqual([]);
});
