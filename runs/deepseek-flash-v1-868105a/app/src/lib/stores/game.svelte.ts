import { getTransitionCues } from "$lib/audio/cues";
import { sfx } from "$lib/audio/sfx";
import {
	buildUpgrade,
	buyHostileTakeover,
	buyProperty,
	createGame,
	declareBankruptcy,
	declineHostileTakeover,
	declinePurchase,
	dismissCard,
	endTurn,
	finishUpgrade,
	mortgageProperty,
	type NewGameOptions,
	type PlayerCount,
	payBlackHoleFuel,
	rollDiceAndMove,
	sellUpgrade,
	useEscapeThrusters,
} from "$lib/engine/game";
import type { GameState } from "$lib/engine/types";
import { audioSession } from "$lib/stores/audio.svelte";
import {
	clearSave,
	type ResumeSummary,
	readSave,
	type SaveIssue,
	summarizeSave,
	writeSave,
} from "$lib/stores/persistence";

export interface ResumeOffer {
	readonly summary: ResumeSummary;
	readonly state: GameState;
}

export interface DiscardedSaveNotice {
	readonly summary: ResumeSummary | null;
	readonly issue: SaveIssue;
}

/** Immutable record of the last rules transition, used by the graphics layer. */
export interface GameTransition {
	readonly id: number;
	readonly previous: GameState;
	readonly next: GameState;
}

class GameSession {
	state = $state<GameState>(createGame(2));
	playerCount = $state<PlayerCount>(2);
	/** In-progress save awaiting a Resume / New Game decision. */
	resumeOffer = $state<ResumeOffer | null>(null);
	/** Explains why a corrupt or outdated save was discarded on load. */
	discardedSave = $state<DiscardedSaveNotice | null>(null);
	/** True once loading resolved without a pending prompt. */
	ready = $state(false);
	/** Latest committed rules transition; cleared on resume/new game. */
	lastTransition = $state<GameTransition | null>(null);

	#autoSave = false;
	#transitionId = 0;

	/** Inspect localStorage for a resumable match. Call once from onMount. */
	checkForResume(): void {
		if (this.ready || this.resumeOffer) return;

		const result = readSave();
		if (result.ok) {
			if (result.save.state.status === "finished") {
				// A finished mission is not resumable; keep the board clean.
				clearSave();
				this.#autoSave = true;
				this.ready = true;
				return;
			}
			// Show the recovered board behind the prompt instead of a placeholder.
			this.state = result.save.state;
			this.lastTransition = null;
			this.playerCount = result.save.state.players.length as PlayerCount;
			this.resumeOffer = {
				summary: summarizeSave(result.save),
				state: result.save.state,
			};
			return;
		}

		if (result.issue !== "missing") {
			this.discardedSave = { summary: null, issue: result.issue };
		}
		this.#autoSave = true;
		this.ready = true;
	}

	resumeGame(): void {
		const offer = this.resumeOffer;
		if (!offer) return;

		this.state = offer.state;
		this.lastTransition = null;
		this.playerCount = offer.state.players.length as PlayerCount;
		this.resumeOffer = null;
		this.discardedSave = null;
		this.#autoSave = true;
		this.ready = true;
		this.persist();
	}

	/** Discard the stored match and relaunch with the same pilots. */
	startFresh(): void {
		const saved = this.resumeOffer?.state ?? null;
		clearSave();
		this.resumeOffer = null;
		this.discardedSave = null;
		this.#autoSave = true;
		this.ready = true;
		this.lastTransition = null;

		if (saved) {
			this.playerCount = saved.players.length as PlayerCount;
			this.state = createGame(this.playerCount, {
				players: saved.players.map((player) => ({
					name: player.name,
					color: player.color,
					icon: player.icon,
				})),
				modifiers: saved.modifiers,
			});
		} else {
			this.state = createGame(this.playerCount);
		}
		this.persist();
	}

	dismissSaveNotice(): void {
		this.discardedSave = null;
	}

	roll(): void {
		this.commit(rollDiceAndMove(this.state));
	}

	endTurn(): void {
		this.commit(endTurn(this.state));
	}

	payFuel(): void {
		this.commit(payBlackHoleFuel(this.state));
	}

	useThrusters(): void {
		this.commit(useEscapeThrusters(this.state));
	}

	buy(): void {
		this.commit(buyProperty(this.state));
	}

	passPurchase(): void {
		this.commit(declinePurchase(this.state));
	}

	buyTakeover(): void {
		this.commit(buyHostileTakeover(this.state));
	}

	declineTakeover(): void {
		this.commit(declineHostileTakeover(this.state));
	}

	dismissDrawnCard(): void {
		this.commit(dismissCard(this.state));
	}

	buildUpgrade(): void {
		this.commit(buildUpgrade(this.state));
	}

	finishUpgrade(): void {
		this.commit(finishUpgrade(this.state));
	}

	sellUpgrade(spaceIndex: number): void {
		this.commit(sellUpgrade(this.state, spaceIndex));
	}

	mortgage(spaceIndex: number): void {
		this.commit(mortgageProperty(this.state, spaceIndex));
	}

	declareBankruptcy(): void {
		this.commit(declareBankruptcy(this.state));
	}

	newGame(playerCount: PlayerCount = this.playerCount): void {
		this.playerCount = playerCount;
		this.beginSession(createGame(playerCount));
	}

	startGame(playerCount: PlayerCount, options: NewGameOptions): void {
		this.playerCount = playerCount;
		this.beginSession(createGame(playerCount, options));
	}

	private beginSession(next: GameState): void {
		sfx.stopPending();
		this.lastTransition = null;
		this.state = next;
		this.#autoSave = true;
		this.ready = true;
		this.persist();
	}

	private commit(next: GameState): void {
		if (next === this.state) return;
		const cues = getTransitionCues(this.state, next);
		const previous = this.state;
		this.lastTransition = { id: ++this.#transitionId, previous, next };
		this.state = next;
		audioSession.unlock();
		sfx.playSequence(cues);
		this.persist();
	}

	private persist(): void {
		if (!this.#autoSave) return;
		writeSave($state.snapshot(this.state) as GameState);
	}
}

export const gameSession = new GameSession();
