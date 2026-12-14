/**
 * Space Monopoly — reactive game store (Svelte 5 runes).
 *
 * Holds the settled GameState plus UI-level presentation flags. The engine
 * stays pure and synchronous; the store only delegates to it. View-layer
 * animation lives in the Board component.
 *
 * `$state` fields are deeply proxified, so the store snapshots to plain data
 * at the engine boundary (`structuredClone` cannot handle proxies).
 */

import { CARD_BY_ID, type DeckName } from "$lib/engine/cards";
import {
	buildUpgrade,
	buySpace,
	buyTakeover,
	createGame,
	declareBankruptcy,
	dismissCard,
	dismissPendingUpgrade,
	endTurn,
	mortgageSpace,
	passSpace,
	passTakeover,
	payFuelAndMove,
	playEscapeThrusters,
	rollDiceAndMove,
	sellUpgrade,
} from "$lib/engine/game";
import type { GameOptions, GameState, PlayerCount, Rng, RollResult } from "$lib/engine/types";
import { clearSave, loadGame, saveGame } from "./persistence";

export type Screen = "setup" | "board" | "help";

/** Setup-screen options passed straight to `createGame`. */
export interface SetupOptions
	extends Pick<
		GameOptions,
		"names" | "colors" | "icons" | "quickStart" | "turnLimit" | "hostileTakeover"
	> {}

const fixedRng = (d1: number, d2: number): Rng => {
	const values = [(d1 - 1) / 6 + 0.01, (d2 - 1) / 6 + 0.01];
	let i = 0;
	return () => (i < values.length ? values[i++] : Math.random());
};

class GameStore {
	screen = $state<Screen>("setup");
	state = $state<GameState | null>(null);
	/** The most recent engine transition — the board animates toward it. */
	lastRoll = $state<RollResult | null>(null);
	/** Increments on every roll/escape — re-triggers ship movement animation. */
	lastRollId = $state(0);
	/** Increments only on rolls — re-triggers the dice tumble. */
	diceId = $state(0);
	/** True while ship movement should animate. */
	animating = $state(false);

	/** Screen the Help screen should return to. */
	helpFrom = $state<Exclude<Screen, "help">>("setup");

	/** Fixed dice for the NEXT roll (deterministic test seam, `?test=1`). */
	diceOverride: [number, number] | null = null;

	/** Saved match awaiting the Resume / Start New Game choice (app load). */
	pendingResume = $state<GameState | null>(null);

	private plainState(): GameState | null {
		return this.state ? $state.snapshot(this.state) : null;
	}

	/** Static snapshot for the test seam (never exposes the reactive proxy). */
	snapshot(): GameState | null {
		return this.plainState();
	}

	/**
	 * Persist the in-progress match. Calls the plain-data snapshot (proxies
	 * cannot survive structuredClone). At victory the match is over — the save
	 * is cleared so reload starts a fresh game.
	 */
	private persist(): void {
		const plain = this.plainState();
		if (!plain || plain.victory) {
			clearSave();
			return;
		}
		saveGame(plain);
	}

	/** Read any saved in-progress match (called once on app load). */
	restoreFromSave(): void {
		if (this.state) return; // a match is already running — never overwrite
		this.pendingResume = loadGame();
	}

	/** Consume the saved match — resume it exactly as it was left. */
	resumeFromSave(): boolean {
		if (!this.pendingResume) return false;
		this.state = this.pendingResume;
		this.pendingResume = null;
		this.screen = "board";
		this.lastRoll = null;
		this.animating = false;
		this.diceOverride = null;
		this.persist();
		return true;
	}

	/** Discard the saved match — leave the app on the Setup screen. */
	discardSavedGame(): void {
		this.pendingResume = null;
		clearSave();
	}

	startGame(count: PlayerCount, options: SetupOptions = {}): void {
		this.state = createGame(count, { ...options });
		this.screen = "board";
		this.lastRoll = null;
		this.animating = false;
		this.diceOverride = null;
		this.pendingResume = null;
		this.persist();
	}

	/** Open the Help screen, returning to wherever it was opened from. */
	openHelp(): void {
		if (this.screen !== "help") {
			this.helpFrom = this.screen;
			this.screen = "help";
		}
	}

	closeHelp(): void {
		this.screen = this.helpFrom;
	}

	resetToSetup(): void {
		this.state = null;
		this.screen = "setup";
		this.lastRoll = null;
		this.animating = false;
		this.diceOverride = null;
		this.pendingResume = null;
		clearSave();
	}

	/** Produces the rng for the next roll (deterministic seam or Math.random). */
	private rng(): Rng {
		if (this.diceOverride) {
			const [d1, d2] = this.diceOverride;
			this.diceOverride = null;
			return fixedRng(d1, d2);
		}
		return Math.random;
	}

	/** Roll dice & move the active player. Returns the settled result. */
	roll(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = rollDiceAndMove(plain, this.rng());
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		this.lastRoll = result;
		this.lastRollId += 1;
		this.diceId += 1;
		return result;
	}

	/** Pay fuel and escape the Black Hole. Returns the settled result. */
	payFuel(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = payFuelAndMove(plain, Math.random);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		this.lastRoll = result;
		this.lastRollId += 1;
		return result;
	}

	/** Play a kept Escape Thrusters card — free Black Hole escape. */
	playThrusters(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = playEscapeThrusters(plain, Math.random);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		this.lastRoll = result;
		this.lastRollId += 1;
		return result;
	}

	/** Dismiss the pending card dialog without changing the ship's fate. */
	dismissCard(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = dismissCard(plain);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Buy the takeover prompt (un-upgraded enemy planet at 2× base price). */
	buyTakeover(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = buyTakeover(plain);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Decline the takeover prompt — rent falls back to the rival. */
	passTakeover(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = passTakeover(plain);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** End the active player's turn. */
	endTurn(): void {
		const plain = this.plainState();
		if (!plain || this.animating) return;
		this.state = endTurn(plain);
		this.persist();
	}

	/** Purchase the pending unowned space. */
	buySpace(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = buySpace(plain);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Pass on the pending unowned space. */
	passSpace(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = passSpace(plain);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Build an upgrade (Outpost or Starbase) on the pending owned property. */
	buildUpgrade(kind: "outpost" | "starbase"): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = buildUpgrade(plain, kind);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Dismiss the pending upgrade prompt without building. */
	dismissUpgrade(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = dismissPendingUpgrade(plain);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Sell an upgrade during the liquidation prompt. */
	sellUpgrade(spaceId: number, kind: "outpost" | "starbase"): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = sellUpgrade(plain, spaceId, kind);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Mortgage a property during the liquidation prompt. */
	mortgageSpace(spaceId: number): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = mortgageSpace(plain, spaceId);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Declare bankruptcy from the liquidation prompt. */
	declareBankruptcy(): RollResult | null {
		const plain = this.plainState();
		if (!plain || this.animating) return null;
		const result = declareBankruptcy(plain);
		if (result.state === plain) return null;
		this.state = result.state;
		this.persist();
		return result;
	}

	/** Reset one player's position (test seam only, `?test=1`). */
	setPositionForTest(playerIndex: number, position: number): void {
		const current = this.plainState();
		if (!current) return;
		const copy = structuredClone(current);
		const p = copy.players[playerIndex];
		if (!p) return;
		p.position = position;
		p.inBlackHole = false;
		p.blackHoleTurns = 0;
		copy.awaitingEscape = null;
		copy.pendingPurchase = null;
		copy.pendingUpgrade = null;
		copy.pendingLiquidation = null;
		copy.pendingCard = null;
		copy.pendingTakeover = null;
		copy.rolledThisTurn = false;
		this.state = copy;
		this.persist();
	}

	/** Set one player's credit balance (test seam only, `?test=1`). */
	setCreditsForTest(playerIndex: number, credits: number): void {
		const current = this.plainState();
		if (!current) return;
		const copy = structuredClone(current);
		const p = copy.players[playerIndex];
		if (!p) return;
		p.credits = credits;
		this.state = copy;
		this.persist();
	}

	/** Set the dice the NEXT roll will produce (test seam only). */
	setDiceForTest(d1: number, d2: number): void {
		this.diceOverride = [d1, d2];
	}

	/**
	 * Force the NEXT card draw (either deck) to be the requested card. Test seam
	 * only — moves the card to the top of its deck. No-op when the card is not
	 * in the state.
	 */
	setCardForNextDraw(cardId: string): void {
		const card = CARD_BY_ID[cardId];
		const current = this.plainState();
		if (!current || !card) return;
		const deckName = card.deck as DeckName;
		const copy = structuredClone(current);
		const deck = copy.decks[deckName];
		const idx = deck.deck.findIndex((c) => c.id === cardId);
		const discardIdx = deck.discard.findIndex((c) => c.id === cardId);
		if (idx < 0 && discardIdx < 0) return;
		if (idx >= 0) deck.deck.splice(idx, 1);
		if (discardIdx >= 0) deck.discard.splice(discardIdx, 1);
		deck.deck.push(card);
		this.state = copy;
		this.persist();
	}

	/** Force a property's ownership — test seam only. */
	setOwnershipForTest(spaceId: number, ownerId: number | null): void {
		const current = this.plainState();
		if (!current?.properties[spaceId]) return;
		const copy = structuredClone(current);
		const rec = copy.properties[spaceId];
		rec.ownerId = ownerId;
		rec.outposts = 0;
		rec.starbase = false;
		this.state = copy;
		this.persist();
	}

	/** Force a player's hold (kept cards) — test seam only. */
	setKeepCardsForTest(playerIndex: number, cardIds: string[]): void {
		const current = this.plainState();
		if (!current) return;
		const copy = structuredClone(current);
		const p = copy.players[playerIndex];
		if (!p) return;
		p.keepCards = [...cardIds];
		// Keep the players' holds consistent with the decks: remove the kept
		// cards from the matching deck + discard piles (kept cards live in hold).
		for (const deckName of ["cosmic-anomaly", "subspace-transmission"] as const) {
			const deck = copy.decks[deckName];
			deck.deck = deck.deck.filter((c) => !cardIds.includes(c.id));
			deck.discard = deck.discard.filter((c) => !cardIds.includes(c.id));
		}
		this.state = copy;
		this.persist();
	}
}

export const game = new GameStore();
