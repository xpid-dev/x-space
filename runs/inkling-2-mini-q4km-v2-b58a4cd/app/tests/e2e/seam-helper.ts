/**
 * Narrow typed accessors for the app's `?test=1` seam. Specs go through these
 * instead of poking around globals; all calls happen in-page via evaluate.
 */
import type { Page } from "@playwright/test";

export interface SeamState {
	playerCount: number;
	currentPlayerIndex: number;
	turnNumber: number;
	roundNumber: number;
	lastRoll: { die1: number; die2: number } | null;
	options: {
		quickStart: boolean;
		turnLimit: boolean;
		hostileTakeover: boolean;
	};
	awaitingEscape: {
		playerId: number;
		fuelCost: number;
		canAfford: boolean;
		moveTotal: number;
		canPlayThrusters: boolean;
	} | null;
	pendingPurchase: { spaceId: number; price: number } | null;
	pendingUpgrade: { spaceId: number } | null;
	pendingLiquidation: { spaceId: number; creditorId: number; rentOwed: number } | null;
	pendingCard: { cardId: string; kept: boolean } | null;
	pendingTakeover: { spaceId: number; ownerId: number; price: number } | null;
	victory: { winnerId: number; reason: string } | null;
	rolledThisTurn: boolean;
	properties: Record<number, { ownerId: number | null; outposts: number; starbase: boolean }>;
	log: { id: number; kind: string; message: string; playerId: number | null }[];
	players: {
		id: number;
		name: string;
		color: string;
		icon: string;
		position: number;
		credits: number;
		inBlackHole: boolean;
		blackHoleTurns: number;
		bankrupt: boolean;
		keepCards: string[];
	}[];
}

/** Wait until the seam is installed (board is mounted and effects ran). */
export async function waitForSeam(page: Page): Promise<void> {
	await page.waitForFunction(() => Boolean(window.__SPACE_MONOPOLY__));
}

export async function seamState(page: Page): Promise<SeamState> {
	const state = await page.evaluate(() => window.__SPACE_MONOPOLY__?.getState() ?? null);
	if (!state) throw new Error("test seam did not return a settled state");
	return state;
}

/** Force the next roll to produce exactly these dice. */
export async function setDice(page: Page, die1: number, die2: number): Promise<void> {
	await page.evaluate(([a, b]) => window.__SPACE_MONOPOLY__?.setDice(a, b), [die1, die2]);
}

/** Reset one player's credit balance (test seam only). */
export async function setCredits(page: Page, playerIndex: number, credits: number): Promise<void> {
	await page.evaluate(
		([i, c]) => window.__SPACE_MONOPOLY__?.setCredits(i, c),
		[playerIndex, credits],
	);
}

/** Reset one player's settled position (clears black-hole state; never touches turn order). */
export async function setPosition(
	page: Page,
	playerIndex: number,
	position: number,
): Promise<void> {
	await page.evaluate(
		([i, p]) => window.__SPACE_MONOPOLY__?.setPosition(i, p),
		[playerIndex, position],
	);
}

/** Await the full roll animation, then read the settled state. */
export async function rollAndSettle(page: Page): Promise<SeamState> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.roll());
	await page.waitForFunction(() => !window.__SPACE_MONOPOLY__?.isAnimating());
	return seamState(page);
}

export async function endTurnAndSettle(page: Page): Promise<SeamState> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.endTurn());
	return seamState(page);
}

/**
 * Open the Setup screen, choose `players`, launch the match and wait for the seam.
 * `setupPlayers` is the desired player count (2–4).
 */
export async function launchNewMatch(page: Page, players: 2 | 3 | 4): Promise<void> {
	await page.goto("/?test=1");
	await page.waitForSelector("main", { state: "visible" });
	await page.getByRole("radio", { name: new RegExp(`${players} Ships`) }).click();
	await page.getByRole("button", { name: `Start the match with ${players} players` }).click();
	await waitForSeam(page);
}

/** Buy the space that is currently pending in the purchase dialog. */
export async function buy(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.buy());
}

/** Pass on the space that is currently pending in the purchase dialog. */
export async function pass(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.pass());
}

/** Build an upgrade (outpost / starbase) on the pending owned property. */
export async function build(page: Page, kind: "outpost" | "starbase"): Promise<void> {
	await page.evaluate((k) => window.__SPACE_MONOPOLY__?.build(k), kind);
}

/** Continue past the upgrade prompt without buying. */
export async function continueUpgrade(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.continueUpgrade());
}

/** Sell one upgrade during the liquidation prompt. */
export async function sellUpgrade(
	page: Page,
	spaceId: number,
	kind: "outpost" | "starbase",
): Promise<void> {
	await page.evaluate(([id, k]) => window.__SPACE_MONOPOLY__?.sellUpgrade(id, k), [
		spaceId,
		kind,
	] as [number, "outpost" | "starbase"]);
}

/** Mortgage a property during the liquidation prompt. */
export async function mortgage(page: Page, spaceId: number): Promise<void> {
	await page.evaluate((id) => window.__SPACE_MONOPOLY__?.mortgage(id), spaceId);
}

/** Force ownership of one property (test seam only). */
export async function setOwnership(
	page: Page,
	spaceId: number,
	ownerId: number | null,
): Promise<void> {
	await page.evaluate(([id, owner]) => window.__SPACE_MONOPOLY__?.setOwnership(id, owner), [
		spaceId,
		ownerId,
	] as [number, number | null]);
}

/** Force the next card draw to be a specific card id. */
export async function setCard(page: Page, cardId: string): Promise<void> {
	await page.evaluate((id) => window.__SPACE_MONOPOLY__?.setCard(id), cardId);
}

/** Set a player's kept cards (Escape Thrusters). */
export async function setKeepCards(
	page: Page,
	playerIndex: number,
	cardIds: string[],
): Promise<void> {
	await page.evaluate(([i, ids]) => window.__SPACE_MONOPOLY__?.setKeepCards(i, ids), [
		playerIndex,
		cardIds,
	] as [number, string[]]);
}

/** Escalate the current turn counter via the Turn-Limit simulation — full end-turn sweep. */
export async function endTurnN(page: Page, count: number): Promise<void> {
	await page.evaluate((n) => {
		for (let i = 0; i < n; i++) window.__SPACE_MONOPOLY__?.endTurn();
	}, count);
}

/** Dismiss the pending card dialog. */
export async function dismissCard(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.dismissCard());
}

/** Buy the pending takeover prompt. */
export async function buyTakeover(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.buyTakeover());
}

/** Decline the pending takeover prompt (rent falls back to the rival). */
export async function passTakeover(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.passTakeover());
}

/** Play a kept Escape Thrusters card — free Black Hole escape. */
export async function playThrusters(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.playThrusters());
	await page.waitForFunction(() => !window.__SPACE_MONOPOLY__?.isAnimating());
}

/** Declare bankruptcy from the liquidation prompt. */
export async function declareBankruptcy(page: Page): Promise<void> {
	await page.evaluate(() => window.__SPACE_MONOPOLY__?.declareBankruptcy());
}
