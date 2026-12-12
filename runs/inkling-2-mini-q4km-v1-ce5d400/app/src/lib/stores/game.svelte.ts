import type { PlayerSetup } from "$lib/engine/game";
import {
	buildUpgrade as buildUpgradeTransition,
	buyProperty as buyPropertyTransition,
	continueCard as continueCardTransition,
	createGame,
	declareBankruptcy as declareBankruptcyTransition,
	endTurn as endTurnTransition,
	keepCard as keepCardTransition,
	mortgageProperty as mortgagePropertyTransition,
	passHostileTakeover as passHostileTakeoverTransition,
	passOnProperty as passOnPropertyTransition,
	payFuel as payFuelTransition,
	rollDiceAndMove as rollDiceAndMoveTransition,
	sellAllUpgrades as sellAllUpgradesTransition,
	skipUpgrade as skipUpgradeTransition,
	takeoverHostileSpace as takeoverHostileSpaceTransition,
	useEscapeThrusters as useEscapeThrustersTransition,
} from "$lib/engine/game";
import type { GameState, PlayerCount, SpeedModifiers } from "$lib/engine/types";
import { clearGameSave, saveGame } from "$lib/stores/persistence";

export interface GameSetupConfig {
	playerCount: PlayerCount;
	players?: PlayerSetup[];
	speedModifiers?: Partial<SpeedModifiers>;
}

/**
 * Reactive game store — a thin Svelte 5 wrapper around the pure engine.
 * All state changes flow through the engine, so rules stay single-sourced
 * in src/lib/engine/. The store owns nothing game-logic besides
 * instantiation and dispatch.
 */
class GameStore {
	state = $state<GameState>(createGame(2));

	/**
	 * Apply an engine transition, persist the result, and skip no-op
	 * transitions entirely (the engine always returns the same object).
	 */
	private apply(next: GameState): void {
		if (next === this.state) return;
		this.state = next;
		saveGame(next);
	}

	/** (Re)start a match from the game setup screen. */
	startGame(config: GameSetupConfig): void {
		const fresh = createGame(config.playerCount, {
			players: config.players,
			speedModifiers: config.speedModifiers,
		});
		this.apply(fresh);
	}

	/** Restore a saved match (validated by the persistence layer). */
	resumeFrom(saved: GameState): void {
		this.apply(saved);
	}

	/** Drop the persisted save — the next match starts clean. */
	discardSave(): void {
		clearGameSave();
	}

	/** Roll both dice and advance the active player. */
	roll(): void {
		this.apply(rollDiceAndMoveTransition(this.state));
	}

	/** End the current player's turn. */
	endTurn(): void {
		this.apply(endTurnTransition(this.state));
	}

	/** Pay fuel to escape the Black Hole. */
	payFuel(): void {
		this.apply(payFuelTransition(this.state));
	}

	/** Buy the property/galaxy the active player landed on. */
	buyProperty(): void {
		this.apply(buyPropertyTransition(this.state));
	}

	/** Pass on the property/galaxy the active player landed on. */
	passOnProperty(): void {
		this.apply(passOnPropertyTransition(this.state));
	}

	/** Build the next Outpost/Starbase on the landed property. */
	buildUpgrade(): void {
		this.apply(buildUpgradeTransition(this.state));
	}

	/** Decline building on the landed property. */
	skipUpgrade(): void {
		this.apply(skipUpgradeTransition(this.state));
	}

	/** Take over an opponent's un-upgraded planet for 2× base price. */
	takeoverHostileSpace(): void {
		this.apply(takeoverHostileSpaceTransition(this.state));
	}

	/** Decline the hostile takeover (pay the normal rent instead). */
	passHostileTakeover(): void {
		this.apply(passHostileTakeoverTransition(this.state));
	}

	/** Sell all owned Outposts/Starbases for 50% back (liquidation). */
	sellAllUpgrades(): void {
		this.apply(sellAllUpgradesTransition(this.state));
	}

	/** Mortgage one owned property for 50% of its price (liquidation). */
	mortgageProperty(spaceIndex: number): void {
		this.apply(mortgagePropertyTransition(this.state, spaceIndex));
	}

	/** Eliminate the active player: transfer credits, release spaces. */
	declareBankruptcy(): void {
		this.apply(declareBankruptcyTransition(this.state));
	}

	/** Keep the card the active player drew (Escape Thrusters). */
	keepCard(): void {
		this.apply(keepCardTransition(this.state));
	}

	/** Discard the card the active player drew. */
	continueCard(): void {
		this.apply(continueCardTransition(this.state));
	}

	/** Escape the Black Hole free with a kept Escape Thrusters card. */
	useEscapeThrusters(): void {
		this.apply(useEscapeThrustersTransition(this.state));
	}
}

export const gameStore = new GameStore();
