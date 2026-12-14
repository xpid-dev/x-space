/**
 * Reactive session wrapper around the pure engine (Svelte 5 runes live in
 * `src/lib/stores/*.svelte.ts`). The engine functions stay pure; this class
 * is the single seam through which the UI (and the E2E test hook) mutates
 * game state: every action replaces `game` wholesale so components always
 * observe a settled, consistent snapshot.
 *
 * Milestone 4 adds the persistence seam: every settled snapshot is mirrored
 * into the versioned `localStorage` autosave slot (see `persistence.ts`), a
 * valid save from a previous visit is offered as a Resume prompt, and the
 * per-transition money delta stays queryable so the view layer can score the
 * economy without the engine ever learning that audio exists.
 */

import {
	buildUpgrade,
	declareBankruptcy,
	declineBuild,
	mortgageProperty,
	passProperty,
	payDebt,
	payRentAndPass,
	purchase,
	sellBuilding,
	takeoverDeed,
	winnerId,
} from "$lib/engine/economy";
import type { Dice, GameOptions } from "$lib/engine/game";
import {
	acknowledgeCard,
	createGame,
	endTurn,
	payFuelEscape,
	rollDice,
	rollDiceAndMove,
	useEscapeThrusters,
} from "$lib/engine/game";
import type { Decks, GameState, PlayerCount, Rng } from "$lib/engine/types";
import { SPACE_COUNT } from "$lib/engine/types";
import { defaultStorage, loadSave, type SaveFile, writeSave } from "./persistence";

/** Which top-level screen the app shows (Help is reachable from Setup and the board HUD). */
export type Screen = "setup" | "board" | "help";

export class GameSession {
	game = $state.raw<GameState | null>(null);

	/** The app's current screen — a view-state, never a gameplay rule. */
	screen = $state.raw<Screen>("setup");

	/** Randomness source for dice and decks; E2E may swap it via the `?seed=` hook (never Math.random patching). */
	rng: Rng = Math.random;

	/**
	 * A valid in-progress match restored from the autosave slot, or null.
	 * While it is non-null the Setup screen offers Resume Game / New Match;
	 * either answer consumes it (Resume replays it, New Match drops it).
	 */
	pendingSave = $state.raw<SaveFile | null>(null);

	/** The storage seam (unit tests and SSR-safe construction inject their own). */
	#storage = defaultStorage();

	/** Credits per crew at the PREVIOUS settled snapshot — powers the money audio cues. */
	#lastCash = new Map<string, number>();

	/** Money movement captured for the snapshot currently on screen (see `moneyDelta`). */
	#moneyEvent: { playerId: string; before: number; delta: number } | null = null;

	constructor() {
		const saved = loadSave(this.#storage);
		// A decided match is a finished story, not a resumable one — clear the slot.
		if (saved !== null && winnerId(saved.game) !== null) {
			writeSave(this.#storage, null);
			this.pendingSave = null;
		} else {
			this.pendingSave = saved;
		}
	}

	/**
	 * Every `game` write funnels through here: capture the money delta against
	 * the previous snapshot, adopt the new snapshot, then mirror it to storage.
	 * The delta is recorded BEFORE the snapshot is adopted so the view layer
	 * (which reads `moneyDelta()` while rendering the new snapshot) sees the
	 * transition, not a no-change self-comparison.
	 */
	#commit(next: GameState | null): void {
		if (next === null) {
			this.#moneyEvent = null;
			this.#lastCash = new Map();
		} else {
			const active = next.players[next.currentPlayerIndex];
			const before = active ? (this.#lastCash.get(active.id) ?? active.credits) : 0;
			this.#moneyEvent = active
				? { playerId: active.id, before, delta: active.credits - before }
				: null;
			this.#lastCash = new Map(next.players.map((p) => [p.id, p.credits]));
		}
		this.game = next;
		writeSave(this.#storage, next);
	}

	/**
	 * How the ACTIVE pilot's balance moved across the transition that produced
	 * the current snapshot (read while rendering that snapshot). The view layer
	 * turns a positive/negative delta into the credit chime / debit sting —
	 * audio lives in the view, the engine never hears about it.
	 */
	moneyDelta(): { playerId: string; before: number; delta: number } | null {
		return this.#moneyEvent;
	}

	/** Start a match (Setup or test seam): custom crew, modifiers and seeded RNG ride along. */
	start(count: PlayerCount, opts: GameOptions = {}): void {
		this.pendingSave = null; // a fresh match consumes any resume offer
		this.#commit(createGame(count, { rng: this.rng, ...opts }));
		this.screen = "board";
	}

	/** Replay the saved snapshot exactly as it was saved (mid-turn included). */
	resumeMatch(): void {
		const saved = this.pendingSave;
		if (saved === null) return;
		this.pendingSave = null;
		this.#commit(saved.game);
		this.screen = "board";
	}

	/** Drop the resume offer without restoring it (New Match path). */
	discardSave(): void {
		this.pendingSave = null;
		writeSave(this.#storage, null);
	}

	/** Open the Field Manual without touching the match (help-from-HUD keeps the turn parked). */
	openHelp(): void {
		this.screen = "help";
	}

	/** Leave the Field Manual back to the board (or Setup when no match runs). */
	closeHelp(): void {
		this.screen = this.game !== null ? "board" : "setup";
	}

	/** Test/debug seam: teleport one ship (state setup, not gameplay travel). */
	place(playerIndex: number, space: number): void {
		if (!this.game) return;
		const clone = structuredClone(this.game);
		const ship = clone.players[playerIndex];
		if (!ship) return;
		ship.position = ((space % SPACE_COUNT) + SPACE_COUNT) % SPACE_COUNT;
		// A teleport is setup, not travel: drop any stale move and leave no
		// prompt behind, so the view renders the ship at its slot instantly
		// (no phantom trail, and no phantom Buy dialog either).
		this.#commit({ ...clone, lastMove: null, prompt: null });
	}

	/** Test seam (E2E setup): rewrite one ship's balance — never a gameplay path. */
	setCredits(playerIndex: number, credits: number): void {
		if (!this.game) return;
		const clone = structuredClone(this.game);
		const ship = clone.players[playerIndex];
		if (!ship) return;
		ship.credits = credits;
		this.#commit(clone);
	}

	/** Test seam (E2E setup): hand a crew an estate to rent-test against. */
	setEstate(playerIndex: number, spaceIndex: number, buildings = 0, mortgaged = false): void {
		if (!this.game) return;
		const clone = structuredClone(this.game);
		const ship = clone.players[playerIndex];
		if (!ship) return;
		clone.properties[spaceIndex] = { ownerId: ship.id, mortgaged, buildings };
		this.#commit(clone);
	}

	/** Roll the active ship's dice — `forced` dice (test seam) bypass the RNG. */
	roll(forced?: Dice): void {
		if (!this.game) return;
		const dice = forced ?? rollDice(this.rng);
		this.#commit(rollDiceAndMove(this.game, dice, this.rng));
	}

	payFuel(): void {
		if (this.game) this.#commit(payFuelEscape(this.game));
	}

	/** Spend a kept Escape Thrusters card to slip out of the Event Horizon (free). */
	useThrusters(): void {
		if (this.game) this.#commit(useEscapeThrusters(this.game));
	}

	/** Acknowledge a drawn card (the card dialog's Continue button). */
	continueCard(): void {
		if (this.game?.prompt?.kind === "card") this.#commit(acknowledgeCard(this.game));
	}

	/* ---- M2 economy actions (all dialog-triggered, all engine-guarded) ---- */

	/** Answer the Buy prompt — annex the landed property. */
	buy(): void {
		if (this.game?.prompt?.kind === "buy") this.#commit(purchase(this.game));
	}

	/** Answer the Buy prompt with Pass (the deed stays unclaimed). */
	pass(): void {
		if (this.game?.prompt?.kind === "buy") this.#commit(passProperty(this.game));
	}

	/** Build the next tier on a Build prompt. */
	build(): void {
		if (this.game?.prompt?.kind === "build") this.#commit(buildUpgrade(this.game));
	}

	/** Skip the on-landing upgrade prompt. */
	declineBuild(): void {
		if (this.game?.prompt?.kind === "build") this.#commit(declineBuild(this.game));
	}

	/** Liquidation prompt: sell one building tier back for 50 % of its cost. */
	sellBuilding(spaceIndex: number): void {
		if (this.game?.prompt?.kind === "liquidate") {
			this.#commit(sellBuilding(this.game, spaceIndex));
		}
	}

	/** Liquidation prompt: mortgage one owned deed for 50 % of its price. */
	mortgage(spaceIndex: number): void {
		if (this.game?.prompt?.kind === "liquidate") {
			this.#commit(mortgageProperty(this.game, spaceIndex));
		}
	}

	/** Liquidation prompt: settle the debt in full (only when solvent). */
	payDebt(): void {
		if (this.game?.prompt?.kind === "liquidate") this.#commit(payDebt(this.game));
	}

	/** Liquidation prompt: strike the colours — the crew is eliminated. */
	declareBankruptcy(): void {
		if (this.game?.prompt?.kind === "liquidate") this.#commit(declareBankruptcy(this.game));
	}

	/** Hostile Takeover prompt: buy the undefended enemy deed out for 2× price. */
	takeover(): void {
		if (this.game?.prompt?.kind === "takeover") this.#commit(takeoverDeed(this.game));
	}

	/** Hostile Takeover prompt: pay the normal rent and let the owner keep the deed. */
	payRent(): void {
		if (this.game?.prompt?.kind === "takeover") this.#commit(payRentAndPass(this.game));
	}

	/** Test seam (E2E setup): replace both deck draw stacks (first entry draws next). */
	setDecks(anomaly: string[], transmission: string[]): void {
		if (!this.game) return;
		const clone = structuredClone(this.game);
		const decks: Decks = {
			anomaly: { draw: [...anomaly], discard: [...clone.decks.anomaly.discard] },
			transmission: { draw: [...transmission], discard: [...clone.decks.transmission.discard] },
		};
		clone.decks = decks;
		this.#commit(clone);
	}

	/** Abandon the match (Victory modal → New Game returns to Setup). */
	reset(): void {
		this.pendingSave = null;
		this.#commit(null);
		this.screen = "setup";
	}

	endTurn(): void {
		if (this.game && this.game.prompt === null) this.#commit(endTurn(this.game));
	}

	get activePlayer(): GameState["players"][number] | null {
		if (!this.game) return null;
		return this.game.players[this.game.currentPlayerIndex] ?? null;
	}

	/** The last crew standing (drives the Victory modal), or null while contested. */
	get winner(): GameState["players"][number] | null {
		if (!this.game) return null;
		const id = winnerId(this.game);
		return id === null ? null : (this.game.players.find((p) => p.id === id) ?? null);
	}
}

export function createSession(): GameSession {
	return new GameSession();
}
