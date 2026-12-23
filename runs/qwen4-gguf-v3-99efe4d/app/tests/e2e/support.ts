/**
 * Shared E2E helpers. Deterministic dice flow through the typed view-layer
 * seam (window.__spaceMonopoly); every wait is a web-first assertion on
 * settled state — never a blind sleep.
 */
import { expect, type Page } from "@playwright/test";
import type { AnimationStats } from "../../src/lib/components/board/animation-stats";
import type {
	AuctionState,
	CardDeck,
	CardId,
	GameState,
	HeldCardId,
	TradeOffer,
} from "../../src/lib/engine/types";
import { SAVE_KEY } from "../../src/lib/stores/save-keys";
import type { DialogKind, GraphicsModeInfo } from "../../src/lib/stores/test-seam";

/**
 * Opens the app, starts a match from the Setup screen, and lands on the board.
 * Stages benign single-card decks (Eclipse / Relay Bonus — credits only, no
 * movement) so Milestone 1/2 specs that roll onto a card space stay fully
 * deterministic now that card spaces draw; Milestone 3 specs re-stage the
 * decks they need before rolling.
 */
export async function startMatch(page: Page, players: 2 | 3 | 4 = 2): Promise<void> {
	await page.goto("/");
	await expect(page.getByTestId("launch-button")).toBeVisible();
	await page.getByTestId(`crew-${players}`).click();
	await page.getByTestId("launch-button").click();
	await expect(page.getByTestId("board")).toBeVisible();
	await page.evaluate(() => {
		window.__spaceMonopoly?.setDeck("cosmicAnomaly", ["eclipse"]);
		window.__spaceMonopoly?.setDeck("subspaceTransmission", ["relayBonus"]);
	});
}

/** Queues the dice for the next roll through the production test seam. */
export async function injectDice(page: Page, d1: number, d2: number): Promise<void> {
	await page.evaluate(
		({ a, b }) => {
			window.__spaceMonopoly?.setDice([a, b]);
		},
		{ a: d1, b: d2 },
	);
}

/** Rolls with injected dice and waits for the token's settled position. */
export async function roll(
	page: Page,
	playerId: number,
	d1: number,
	d2: number,
	expectedPosition: string,
): Promise<void> {
	await injectDice(page, d1, d2);
	await page.getByTestId("roll-button").click();
	await expect(page.getByTestId(`token-${playerId}`)).toHaveAttribute(
		"data-position",
		expectedPosition,
	);
}

/**
 * The current dialog owning the turn, read through the test seam — a settled
 * store value, so helpers never race the dialog animation.
 */
export async function getDialog(page: Page): Promise<DialogKind | null> {
	return page.evaluate(() => window.__spaceMonopoly?.getDialog() ?? null);
}

/** The live Orbital Auction (M7), read through the test seam. */
export async function getAuction(page: Page): Promise<AuctionState | null> {
	return page.evaluate(() => window.__spaceMonopoly?.getAuction() ?? null);
}

/** The pending trade offer (M7), read through the test seam. */
export async function getTrade(page: Page): Promise<TradeOffer | null> {
	return page.evaluate(() => window.__spaceMonopoly?.getTrade() ?? null);
}

/**
 * Drains an open Orbital Auction by having every remaining bidder drop, so the
 * space goes unclaimed (M7: a pass on an unclaimed landing opens the gavel;
 * this restores the "unowned" end state). Human-actor auctions only — each
 * drop is synchronous and `dropFromAuction` always resigns the CURRENT actor,
 * so the loop never depends on re-render timing. An AI-actor auction should be
 * claimed via Buy in the spec instead. Web-first: reads the settled auction
 * through the seam each beat, never a blind sleep.
 */
export async function dropAuctionToUnclaimed(page: Page): Promise<void> {
	for (let guard = 0; guard < 8; guard += 1) {
		const auction = await getAuction(page);
		if (auction === null) return;
		await page.getByTestId("auction-drop").click();
	}
	const settled = await getAuction(page);
	if (settled !== null) {
		throw new Error("dropAuctionToUnclaimed: the auction never settled");
	}
}

/** Stages a player's credit balance deterministically. */
export async function setCredits(page: Page, playerId: number, credits: number): Promise<void> {
	await page.evaluate(
		({ id, amount }) => {
			window.__spaceMonopoly?.setCredits(id, amount);
		},
		{ id: playerId, amount: credits },
	);
}

/** Stages a player's ring position; tokens snap instead of flying. */
export async function setPosition(page: Page, playerId: number, position: number): Promise<void> {
	await page.evaluate(
		({ id, pos }) => {
			window.__spaceMonopoly?.setPosition(id, pos);
		},
		{ id: playerId, pos: position },
	);
}

/** Stages a deck's draw pile for a deterministic card draw. */
export async function setDeck(
	page: Page,
	deck: CardDeck,
	drawPile: readonly CardId[],
): Promise<void> {
	await page.evaluate(
		({ deckName, pile }) => {
			window.__spaceMonopoly?.setDeck(deckName, pile);
		},
		{ deckName: deck, pile: [...drawPile] },
	);
}

/** Stages a player's held keepable cards. */
export async function setHeldCards(
	page: Page,
	playerId: number,
	cards: readonly HeldCardId[],
): Promise<void> {
	await page.evaluate(
		({ id, held }) => {
			window.__spaceMonopoly?.setHeldCards(id, held);
		},
		{ id: playerId, held: [...cards] },
	);
}

/** Traps (or frees) a player on the Black Hole. */
export async function setTrapped(page: Page, playerId: number, trapped: boolean): Promise<void> {
	await page.evaluate(
		({ id, stuck }) => {
			window.__spaceMonopoly?.setTrapped(id, stuck);
		},
		{ id: playerId, stuck: trapped },
	);
}

/** Stages ownership of a space (null releases it; optional upgrade/mortgage). */
export async function setOwner(
	page: Page,
	index: number,
	ownerId: number | null,
	upgrades = 0,
	mortgaged = false,
): Promise<void> {
	await page.evaluate(
		({ tile, owner, level, mortgage }) => {
			window.__spaceMonopoly?.setOwner(tile, owner, level, mortgage);
		},
		{ tile: index, owner: ownerId, level: upgrades, mortgage: mortgaged },
	);
}

/**
 * Waits for the app's own autosave to settle before a reload (M4): the save
 * key appears the moment the store's persist effect flushes. M7 writes the v3
 * key (legacy v1/v2 saves are migrated + normalized at boot). Web-first — no
 * blind sleeps, no fixed waits.
 */
export async function waitForAutosave(page: Page): Promise<void> {
	await page.waitForFunction((key) => localStorage.getItem(key) !== null, SAVE_KEY);
}

/**
 * M7 reload-persistence: waits until the persisted v3 envelope actually carries
 * the slot under test — `game.auction` (an open gavel) or the envelope-level
 * `pendingTrade` (an open offer). The autosave effect flushes on every
 * transition, but a reload must not race it, so this polls the SETTLED save
 * instead of sleeping; the resume below then restores the exact state.
 */
export async function waitForSaveSlot(page: Page, slot: "auction" | "pendingTrade"): Promise<void> {
	await page.waitForFunction(
		({ key, which }) => {
			try {
				const raw = localStorage.getItem(key);
				if (raw === null) return false;
				const save = JSON.parse(raw) as { game?: { auction?: unknown }; pendingTrade?: unknown };
				return which === "auction" ? save.game?.auction != null : save.pendingTrade != null;
			} catch {
				return false;
			}
		},
		{ key: SAVE_KEY, which: slot },
	);
}

/** The AI turn surface (M6), read through the typed test seam. */
export async function getAi(page: Page): Promise<{ active: boolean; speed: string }> {
	return page.evaluate(() => window.__spaceMonopoly?.getAi() ?? { active: false, speed: "normal" });
}

/**
 * Waits for the AI turn driver to complete at least `minTurns` turns (M6):
 * polls the settled turnCount through the seam — never a blind sleep.
 */
export async function waitForAiTurns(page: Page, minTurns: number): Promise<void> {
	await expect
		.poll(async () => (await getState(page))?.turnCount ?? 0, { timeout: 20_000 })
		.toBeGreaterThanOrEqual(minTurns);
}

/** Audio-stack counters installed by the audio spec's init script. */
export async function getAudioStats(page: Page): Promise<{ contexts: number; oscStarts: number }> {
	return page.evaluate(() => {
		const w = window as unknown as { __oscStarts?: number; __audioContexts?: number };
		return { contexts: w.__audioContexts ?? 0, oscStarts: w.__oscStarts ?? 0 };
	});
}

/** The graphics mode surface (M5), read through the typed test seam. */
export async function getGraphicsMode(page: Page): Promise<GraphicsModeInfo> {
	return page.evaluate(() => {
		const info = window.__spaceMonopoly?.getGraphicsMode();
		if (info === undefined) throw new Error("graphics seam missing");
		return info;
	});
}

/** Live animation instrumentation (M5): rAF/WAAPI loop accounting. */
export async function getAnimationStats(page: Page): Promise<AnimationStats> {
	return page.evaluate(() => {
		const stats = window.__spaceMonopoly?.getAnimationStats();
		if (stats === undefined) throw new Error("animation-stats seam missing");
		return stats;
	});
}

/**
 * Guarantees Enhanced Visuals is the effective mode (M5). The boot default is
 * machine-dependent by design (capability detection), so specs that need the
 * enhanced layer flip the toggle explicitly instead of assuming a default.
 * Callers must ensure no dialog owns the turn (dialog overlays block HUD
 * clicks) — typically right after startMatch() or endTurn().
 */
export async function ensureEnhanced(page: Page): Promise<void> {
	const info = await getGraphicsMode(page);
	if (info.mode !== "enhanced") {
		await page.getByTestId("graphics-toggle").click();
	}
	await expect(page.getByTestId("graphics-toggle")).toHaveAttribute("data-mode", "enhanced");
}

/**
 * Resolves every landing dialog the roll produced, then ends the turn. The
 * seam read is deterministic — no sleeps, no animation races. M3 adds the
 * card presentation (Continue) and the Hostile Takeover prompt (decline →
 * pay rent, the M2 default); M1/M2 specs never own property, so Pass/Skip
 * keeps their original intent.
 */
export async function endTurn(page: Page): Promise<void> {
	for (let guard = 0; guard < 4; guard += 1) {
		const dialog = await getDialog(page);
		if (dialog === "card") await page.getByTestId("card-continue-button").click();
		else if (dialog === "buy") await page.getByTestId("pass-button").click();
		else if (dialog === "upgrade") await page.getByTestId("skip-upgrade-button").click();
		else if (dialog === "takeover") await page.getByTestId("takeover-rent-button").click();
		else break;
	}
	// M7: a pass on an unclaimed landing opens the gavel — drain it (every
	// bidder drops, the space goes unclaimed) so the turn can actually end.
	await dropAuctionToUnclaimed(page);
	await page.getByTestId("end-turn-button").click();
	await expect(page.getByTestId("roll-button")).toBeVisible();
}

/** Collects uncaught page errors and console errors for zero-error assertions. */
export function collectErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (err) => errors.push(err.message));
	page.on("console", (msg) => {
		if (msg.type() === "error") errors.push(msg.text());
	});
	return errors;
}

/** Reads the settled engine state through the test seam. */
export async function getState(page: Page): Promise<GameState | null> {
	return page.evaluate(() => window.__spaceMonopoly?.getState() ?? null);
}
