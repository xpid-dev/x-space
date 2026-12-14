/**
 * Svelte 5 reactive wrapper around the pure engine.
 *
 * The engine stays pure; this module owns the single live `GameState` and
 * exposes narrow, guarded actions for the view layer. `$state.raw` is enough
 * because every engine transition returns a fresh state object. Actions are
 * deliberately silent no-ops when their preconditions are unmet (wrong phase,
 * no pending decision, mid-animation) so the UI can never crash the match.
 */

import { type SfxName, sfx } from "$lib/audio/sfx";
import { ESCAPE_THRUSTERS_KEY } from "$lib/engine/cards";
import {
	createGame,
	debugPlacePlayer,
	debugSetBuildings,
	debugSetCredits,
	debugSetMortgaged,
	debugSetOwner,
	debugSetTurn,
	endTurn,
	buildOutpost as engineBuildOutpost,
	buildStarbase as engineBuildStarbase,
	declareBankruptcy as engineDeclareBankruptcy,
	mortgageProperty as engineMortgage,
	playEscapeThrusters as enginePlayEscapeThrusters,
	resolveBuy as engineResolveBuy,
	resolveCard as engineResolveCard,
	resolveTakeover as engineResolveTakeover,
	resolveUpgrade as engineResolveUpgrade,
	sellBuilding as engineSellBuilding,
	settleDebt as engineSettleDebt,
	unmortgageProperty as engineUnmortgage,
	payBlackHoleFuel,
	rollDiceAndMove,
} from "$lib/engine/game";
import type { CardDeck, GameState, ShipSetup, SpeedModifiers } from "$lib/engine/types";
import { clearSavedGame, loadSavedGame, saveGame } from "$lib/stores/persistence";

/** Everything the Setup screen hands to a new match. */
export interface GameConfig {
	/** Custom captains (name, color, icon); omitted → engine defaults. */
	readonly players?: readonly ShipSetup[];
	/** Optional Fast-Pace Modifiers; every flag defaults OFF. */
	readonly modifiers?: Partial<SpeedModifiers>;
	/** Inject a PRNG seed for deterministic games (tests, E2E). */
	readonly seed?: number;
}

let state = $state.raw<GameState | null>(null);
let animating = $state(false);
/** A resumable match detected at boot (null when storage is empty/corrupt). */
let savedGame = $state.raw<GameState | null>(loadSavedGame());
/** Test seam only: exact dice values for the next roll (never set by UI). */
let forcedDice: [number, number] | null = null;
/** Test seam only: force the next card draw (never set by UI). */
let forcedCard: { deck: CardDeck; cardId: number } | null = null;

/** Log kinds that carry a synthesized sound, in play order. */
const SFX_BY_LOG_KIND: Readonly<Partial<Record<string, SfxName>>> = {
	roll: "dice",
	warp: "warp",
	blackhole: "blackhole",
	payout: "credits",
	build: "build",
	fuel: "fuel",
	victory: "victory",
};

/**
 * Drive SFX from the engine's typed activity log: every transition appends
 * log entries, so diffing new entries against the last seen id gives a single
 * chokepoint that can never miss a sound — including card-driven moves.
 * Entries are staggered slightly so simultaneous events layer instead of
 * clipping. Restored/resumed games pass `prev === null` and stay silent.
 */
function syncAudio(prev: GameState | null, next: GameState): void {
	if (prev === null || sfx.muted) return;
	const fresh = next.log.filter((entry) => entry.id >= prev.logSeq);
	let offset = 0;
	for (const entry of fresh) {
		const name = SFX_BY_LOG_KIND[entry.kind];
		if (name) sfx.play(name, offset);
		offset += 110;
	}
}

/**
 * The single write path for the live match: adopt a settled state, mirror it
 * to localStorage (auto-save after every transition), and fire audio cues.
 */
function apply(next: GameState): void {
	syncAudio(state, next);
	state = next;
	saveGame(next);
}

export const game = {
	get state(): GameState | null {
		return state;
	},
	/** The resumable match detected at boot, if any (Setup screen prompt). */
	get saved(): GameState | null {
		return savedGame;
	},
	get isAnimating(): boolean {
		return animating;
	},

	setAnimating(value: boolean): void {
		animating = value;
	},

	/** Resume the persisted match (Setup screen → board). */
	resume(): void {
		if (!savedGame) return;
		state = savedGame;
		savedGame = null;
		forcedDice = null;
		forcedCard = null;
		animating = false;
	},

	/** Begin a new match (Setup screen → board). */
	start(config: GameConfig): void {
		const playerCount = config.players?.length ?? 2;
		const next = createGame(playerCount as 2 | 3 | 4, {
			...(config.seed === undefined ? {} : { seed: config.seed }),
			...(config.players ? { players: config.players } : {}),
			...(config.modifiers ? { modifiers: config.modifiers } : {}),
		});
		forcedDice = null;
		forcedCard = null;
		animating = false;
		savedGame = null;
		// A fresh match replaces the save; skip the audio diff (prev may be stale).
		state = next;
		saveGame(next);
	},

	/** Abandon the current match and return to the Setup screen. */
	reset(): void {
		state = null;
		savedGame = null;
		forcedDice = null;
		forcedCard = null;
		animating = false;
		clearSavedGame();
	},

	roll(): void {
		if (!state || state.phase !== "roll" || animating) return;
		apply(
			rollDiceAndMove(state, {
				...(forcedDice ? { dice: forcedDice } : {}),
				...(forcedCard ? { forcedCard } : {}),
			}),
		);
		forcedDice = null;
		forcedCard = null;
	},

	/** Manual Black Hole fuel burn (only while trapped, during the roll phase). */
	payFuel(): void {
		if (!state || state.phase !== "roll" || animating) return;
		const player = state.players[state.currentPlayerIndex];
		if (!player?.inBlackHole) return;
		apply(payBlackHoleFuel(state));
	},

	/** Play a kept Escape Thrusters card for a free Black Hole escape. */
	playThrusters(): void {
		if (!state || state.phase !== "roll" || animating) return;
		const player = state.players[state.currentPlayerIndex];
		if (!player?.inBlackHole || !player.keptCards.includes(ESCAPE_THRUSTERS_KEY)) return;
		apply(enginePlayEscapeThrusters(state));
	},

	/** End the current turn (engine skips bankrupt ships). */
	endTurn(): void {
		if (!state || state.phase !== "end-turn" || state.pending || animating) return;
		apply(endTurn(state));
	},

	/** Resolve the Buy/Pass prompt (only while a purchase is pending). */
	buy(choice: "buy" | "pass"): void {
		if (!state || state.pending?.kind !== "buy" || animating) return;
		apply(engineResolveBuy(state, choice));
	},

	/** Apply the drawn card's effect (only while a card is pending). */
	resolveCard(): void {
		if (!state || state.pending?.kind !== "card" || animating) return;
		apply(engineResolveCard(state));
	},

	/** Resolve the Hostile Takeover prompt: seize the rival planet or pay rent. */
	resolveTakeover(choice: "seize" | "decline"): void {
		if (!state || state.pending?.kind !== "takeover" || animating) return;
		apply(engineResolveTakeover(state, choice));
	},

	/** Close the Upgrade prompt without building. */
	closeUpgrade(): void {
		if (!state || state.pending?.kind !== "upgrade" || animating) return;
		apply(engineResolveUpgrade(state));
	},

	/** Raise an Outpost on the space under the open Upgrade prompt. */
	buildOutpost(): void {
		if (!state || state.pending?.kind !== "upgrade" || animating) return;
		apply(engineBuildOutpost(state));
	},

	/** Raise the Starbase (tier 4) over the open Upgrade prompt. */
	buildStarbase(): void {
		if (!state || state.pending?.kind !== "upgrade" || animating) return;
		apply(engineBuildStarbase(state));
	},

	/** Liquidation: sell one building back at 50%. */
	sellBuilding(space: number, kind: "outpost" | "starbase"): void {
		if (!state || state.pending?.kind !== "liquidate" || animating) return;
		apply(engineSellBuilding(state, space, kind));
	},

	/** Liquidation: mortgage an unbuilt holding for 50% of its price. */
	mortgage(space: number): void {
		if (!state || state.pending?.kind !== "liquidate" || animating) return;
		apply(engineMortgage(state, space));
	},

	/** Liquidation: lift a mortgage (principal + 10% interest). */
	unmortgage(space: number): void {
		if (!state || state.pending?.kind !== "liquidate" || animating) return;
		apply(engineUnmortgage(state, space));
	},

	/** Liquidation: pay the debt once credits allow it. */
	payDebt(): void {
		if (!state || state.pending?.kind !== "liquidate" || animating) return;
		apply(engineSettleDebt(state));
	},

	/** Liquidation: give up — eliminate this ship and hand everything over. */
	declareBankruptcy(): void {
		if (!state || state.pending?.kind !== "liquidate" || animating) return;
		apply(engineDeclareBankruptcy(state));
	},

	/** Rematch: same crew, colors, icons and modifiers — fresh board. */
	rematch(): void {
		if (!state) return;
		const config: GameConfig = {
			players: state.players.map(({ name, shipColor, shipIcon }) => ({
				name,
				shipColor,
				shipIcon,
			})),
			modifiers: state.modifiers,
		};
		const next = createGame((config.players?.length ?? 2) as 2 | 3 | 4, config);
		forcedDice = null;
		forcedCard = null;
		animating = false;
		state = next;
		saveGame(next);
	},

	// ---- Test seam (installed on `window` only with ?xspace-test) ----

	setNextDice(a: number, b: number): void {
		forcedDice = [a, b];
	},

	setNextCard(deck: CardDeck, cardId: number): void {
		forcedCard = { deck, cardId };
	},

	setTurn(turn: number): void {
		if (state) apply(debugSetTurn(state, turn));
	},

	placePlayer(playerIndex: number, space: number): void {
		if (state) apply(debugPlacePlayer(state, playerIndex, space));
	},

	setCredits(playerIndex: number, credits: number): void {
		if (state) apply(debugSetCredits(state, playerIndex, credits));
	},

	setOwner(space: number, playerIndex: number | null): void {
		if (state) apply(debugSetOwner(state, space, playerIndex));
	},

	setBuildings(space: number, level: number): void {
		if (state) apply(debugSetBuildings(state, space, level));
	},

	setMortgaged(space: number, mortgaged: boolean): void {
		if (state) apply(debugSetMortgaged(state, space, mortgaged));
	},

	/** JSON-safe snapshot for E2E assertions. */
	snapshot(): GameState | null {
		return state ? (JSON.parse(JSON.stringify(state)) as GameState) : null;
	},
};
