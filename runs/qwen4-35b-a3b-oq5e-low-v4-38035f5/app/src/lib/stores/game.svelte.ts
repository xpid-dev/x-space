/**
 * Reactive Svelte 5 store wrapping the pure engine (docs/ENGINEERING.md §1).
 * Screen flow: Setup (first screen) → Board. Holds the injectable RNG — the `?seed=`
 * query seam makes E2E dice deterministic without ever touching engine purity.
 *
 * E2E seams: `?seed=<int>` pins the dice stream; `?credits=<int>` overrides commander 0's
 * starting reserve (used to force liquidation/bankruptcy scenarios deterministically).
 *
 * M4 persistence: every settled transition is auto-saved to `localStorage` through
 * `apply()`; a validated save detected at load drives the Setup Resume/New Game CTAs.
 * Resume restores both RNG streams from their snapshots (ignoring `?seed=`/`?credits=`
 * seams — the saved state is the source of truth). Mute is persisted alongside.
 *
 * M6 (docs/7-milestone-ai-opponents.md): seats carry Human/AI Pilot configuration;
 * AI turns are driven by the view-layer AiController over the pure engine (ai.ts).
 * M7 (docs/8-milestone-trading-auctions.md): Orbital Auctions + Direct Asset Trading
 * commands live in ./m7-commands (composed like the controller); the save payload is
 * schema v3 (auction/trade pending sessions) with lossless v1/v2 migration in
 * persistence.ts + migrate.ts. Human roll/decision/end-turn calls are locked while
 * `ai.aiActive` — the controller drives the bridge through the unguarded internal
 * transitions only.
 */

import { play as playSfx, type SfxName, setMuted } from "$lib/audio/sfx";
import type { AiAction, AiSeatConfig } from "$lib/engine/ai";
import {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	createGame,
	declareBankruptcy,
	declinePrompt,
	declineTakeover,
	endTurn,
	mortgageProperty,
	payDebt,
	resolveCard,
	rollDiceAndMove,
	sellUpgrade,
} from "$lib/engine/game";
import { createRng, type SeededRng } from "$lib/engine/rng";
import type { GameState, PlayerCount, RosterSeat, SpeedModifiers } from "$lib/engine/types";
import { Choreographer } from "$lib/motion/choreography.svelte";
import { executeAiAction } from "$lib/stores/ai-bridge";
import { type AiTurnHost, aiController } from "$lib/stores/ai-controller.svelte";
import { m7Commands } from "$lib/stores/m7-commands.svelte";
import {
	clearSave,
	loadMuted,
	loadSave,
	type SavePayload,
	saveGame,
	saveMuted,
} from "$lib/stores/persistence";
import { buildMatchStreams, readCreditsSeam, readSeed } from "$lib/stores/url-seams";

export type Screen = "setup" | "board";

class GameStore implements AiTurnHost {
	screen = $state<Screen>("setup");
	state = $state<GameState | null>(null);
	readonly choreo = new Choreographer();
	/** Victory modal dismissed (board stays frozen; CTA re-opens the debrief). */
	victoryAcked = $state(false);
	/** Flight Manual (Help) overlay — mounted outside the screen switch so it never
	 * unmounts the board mid-match. */
	helpOpen = $state(false);
	/** M4: ring index open in the Sector Tactical Dossier inspector (null = closed).
	 * Read-only; independent of `phase`/choreography so it never disrupts a turn. */
	inspectIndex = $state<number | null>(null);
	/** M4: persistent audio mute (x-space.muted.v1), pushed into the synth. */
	muted = $state(false);
	/** M4: validated save detected at load — drives the Setup Resume/New Game CTAs. */
	savedMatch = $state<SavePayload | null>(null);
	/** M6: per-seat Human/AI Pilot configuration (index-aligned to players). */
	aiSeatConfigs = $state<readonly AiSeatConfig[]>([]);
	/** M6: the view-layer AI turn controller (paced, leak-free, speed-persisted). */
	readonly ai = aiController;
	/** M7: Orbital Auction + Direct Asset Trading commands (docs/8). */
	readonly m7 = m7Commands;

	/** Dice + deck + AI RNG streams. Null ⇒ unseeded match runs on Math.random (no snapshot). */
	private diceRng: SeededRng | null = null;
	private deckRng: SeededRng | null = null;
	private aiRng: SeededRng | null = null;

	constructor() {
		// SSR-safe: loadSave/loadMuted guard on `typeof window` and degrade silently.
		this.savedMatch = loadSave();
		this.muted = loadMuted();
		setMuted(this.muted);
		aiController.attach(this);
		m7Commands.attach({
			m7State: () => this.state,
			m7Act: (transition, sfx) => this.act(transition, sfx),
			m7Commit: (transition, sfx) => this.m7Commit(transition, sfx),
			m7AiActive: () => this.ai.aiActive,
			m7SeatConfigs: () => this.aiSeatConfigs,
		});
	}

	/** Persist the current state + RNG snapshots (no-op when no match is live). */
	private persist(): void {
		const state = this.state;
		if (state === null) {
			return;
		}
		saveGame(
			state,
			{
				dice: this.diceRng?.getState() ?? null,
				deck: this.deckRng?.getState() ?? null,
				ai: this.aiRng?.getState() ?? null,
			},
			this.victoryAcked,
			this.aiSeatConfigs,
		);
	}

	/** Assign a settled transition and auto-save it (M4: save after every transition).
	 * M6: also pokes the AI controller — starting the loop when the next seat is AI. */
	private apply(state: GameState): void {
		this.state = state;
		this.persist();
		this.ai.notify();
	}

	/** Launch a match: fresh engine state, seeded (or ambient) rng, board screen.
	 * Deck shuffles + Quick Start draws consume a *derived* stream (seed XOR constant) so
	 * the pinned dice seeds (E2E 20/23) stay byte-identical across milestones. The AI
	 * decision stream derives from yet another constant — never touching dice/deck. */
	start(
		count: PlayerCount,
		roster?: readonly RosterSeat[],
		modifiers?: SpeedModifiers,
		aiSeats?: readonly AiSeatConfig[],
	): void {
		const seed = readSeed();
		const creditsSeam = readCreditsSeam();
		const streams = buildMatchStreams(seed);
		this.diceRng = streams.dice;
		this.deckRng = streams.deck;
		this.aiRng = streams.ai;
		this.aiSeatConfigs =
			aiSeats !== undefined
				? [...aiSeats]
				: Array.from({ length: count }, () => ({ controller: "human", profile: "conservative" }));
		this.choreo.cancel();
		this.ai.cancel();
		let state = createGame(count, roster, modifiers, this.deckRng?.rng ?? Math.random);
		if (creditsSeam !== null) {
			state = {
				...state,
				players: state.players.map((player, index) =>
					index === 0 ? { ...player, credits: creditsSeam } : player,
				),
			};
		}
		this.victoryAcked = false;
		this.inspectIndex = null;
		this.m7.closeTradeComposer();
		this.apply(state);
		this.screen = "board";
	}

	/** Restore the saved match (M4): state + RNG snapshots + victory ack, choreography idle.
	 * A resumed match lands ships at their saved destinations instantly — state is saved
	 * at transition time, pre-choreography (deliberate; pinned by the persistence E2E).
	 * M6: seat configs + AI stream restore too; a resumed AI seat hands the bridge
	 * straight to the controller. */
	resume(): void {
		const save = this.savedMatch;
		if (save === null) {
			return;
		}
		this.choreo.cancel();
		this.ai.cancel();
		this.diceRng = save.diceRngState !== null ? createRng(0) : null;
		this.diceRng?.setState(save.diceRngState ?? 0);
		this.deckRng = save.deckRngState !== null ? createRng(0) : null;
		this.deckRng?.setState(save.deckRngState ?? 0);
		this.aiRng = save.aiRngState !== null ? createRng(0) : null;
		this.aiRng?.setState(save.aiRngState ?? 0);
		this.aiSeatConfigs = save.seats;
		this.victoryAcked = save.victoryAcked;
		this.inspectIndex = null;
		this.m7.closeTradeComposer();
		this.state = save.state;
		this.screen = "board";
		this.ai.notify();
	}

	/** Discard the detected save (Setup "Start New Game" path). */
	discardSave(): void {
		clearSave();
		this.savedMatch = null;
	}

	/** Roll for the active commander; the choreography director animates toward it.
	 * Locked while an AI Pilot holds the bridge (M6 control safety) and while a trade
	 * offer is pending (M7 — the bridge waits for the verdict before rolling). */
	roll(): void {
		const state = this.state;
		if (
			!state ||
			state.winnerId !== null ||
			state.phase !== "awaiting-roll" ||
			state.trade !== null ||
			!this.choreo.settled ||
			this.ai.aiActive
		) {
			return;
		}
		this.rollInternal();
	}

	/** Unguarded roll — the AI controller's exclusive path (never called by UI). */
	private rollInternal(): void {
		const state = this.state;
		if (
			!state ||
			state.winnerId !== null ||
			state.phase !== "awaiting-roll" ||
			state.trade !== null ||
			!this.choreo.settled
		) {
			return;
		}
		const result = rollDiceAndMove(state, this.diceRng?.rng ?? Math.random);
		this.apply(result.state);
		this.choreo.play(result);
	}

	/** Resolve a pending buy/upgrade/liquidation/draw/takeover prompt with its pure action. */
	buy(): void {
		this.act((state) => buyProperty(state), "credit");
	}

	pass(): void {
		this.act((state) => declinePrompt(state));
	}

	build(): void {
		this.act((state) => buildUpgrade(state), "build");
	}

	sell(spaceIndex: number): void {
		this.act((state) => sellUpgrade(state, spaceIndex));
	}

	mortgage(spaceIndex: number): void {
		this.act((state) => mortgageProperty(state, spaceIndex));
	}

	payDebt(): void {
		this.act((state) => payDebt(state));
	}

	bankrupt(): void {
		this.act((state) => declareBankruptcy(state));
	}

	/** Acknowledge the drawn card and apply its effect (turn ends after card moves). */
	resolveCard(): void {
		this.act((state) => resolveCard(state));
	}

	/** Accept a Hostile Takeover offer (2× list price, ownership transfers). */
	acceptTakeover(): void {
		this.act((state) => acceptTakeover(state), "credit");
	}

	/** Decline a takeover offer — the normal rent path resolves instead. */
	declineTakeover(): void {
		this.act((state) => declineTakeover(state));
	}

	toggleHelp(): void {
		this.helpOpen = !this.helpOpen;
	}

	closeHelp(): void {
		this.helpOpen = false;
	}

	/** Open the Sector Tactical Dossier for a ring index (read-only; turn-safe). */
	inspect(spaceIndex: number): void {
		this.inspectIndex = spaceIndex;
	}

	closeInspect(): void {
		this.inspectIndex = null;
	}

	/** Persist the mute preference and push it into the synth (no cue fires while muted). */
	toggleMuted(): void {
		this.muted = !this.muted;
		saveMuted(this.muted);
		setMuted(this.muted);
	}

	/** Dismiss the victory debrief (the match stays frozen); CTA can reopen it. */
	ackVictory(): void {
		this.victoryAcked = true;
		this.persist();
	}

	reopenVictory(): void {
		this.victoryAcked = false;
	}

	/** Hand the bridge to the next commander (locked while an AI Pilot is active). */
	endTurn(): void {
		const state = this.state;
		if (
			state?.phase !== "awaiting-end" ||
			state.winnerId !== null ||
			!this.choreo.settled ||
			this.ai.aiActive
		) {
			return;
		}
		this.endTurnInternal();
	}

	private endTurnInternal(): void {
		const state = this.state;
		if (state?.phase !== "awaiting-end" || state.winnerId !== null || !this.choreo.settled) {
			return;
		}
		this.apply(endTurn(state));
	}

	/** Abort the match and return to the Setup screen (cancels all queued beats, any
	 * executing AI turn, and clears the persisted save — a fresh launch must never
	 * resurrect a stale match). */
	newGame(): void {
		this.choreo.cancel();
		this.ai.cancel();
		this.state = null;
		this.aiSeatConfigs = [];
		this.m7.closeTradeComposer();
		clearSave();
		this.savedMatch = null;
		this.victoryAcked = false;
		this.helpOpen = false;
		this.inspectIndex = null;
		this.screen = "setup";
	}

	/** Shared guard for decision actions: live match, settled choreography, prompt phase.
	 * Locked while an AI Pilot is active (M6 control safety). */
	private act(transition: (state: GameState) => GameState, sfx?: SfxName): void {
		if (this.ai.aiActive) {
			return;
		}
		this.actInternal(transition, sfx);
	}

	/** Unguarded decision path — the AI controller's exclusive path (never called by UI). */
	private actInternal(transition: (state: GameState) => GameState, sfx?: SfxName): void {
		const state = this.state;
		if (!state || state.winnerId !== null || state.phase !== "decision") {
			return;
		}
		this.apply(transition(state));
		if (sfx !== undefined) {
			playSfx(sfx);
		}
	}

	/** Phase-agnostic M7 commit (./m7-commands): trades run in `awaiting-roll`, so the
	 * decision-phase guard of actInternal doesn't apply — the engine transitions
	 * validate their own preconditions (proposer/recipient, balances, session state). */
	private m7Commit(transition: (state: GameState) => GameState, sfx?: SfxName): void {
		const state = this.state;
		if (!state || state.winnerId !== null) {
			return;
		}
		this.apply(transition(state));
		if (sfx !== undefined) {
			playSfx(sfx);
		}
	}

	// ——— M6 AiTurnHost seam (implemented for the AI controller) ———

	aiState(): GameState | null {
		return this.state;
	}

	aiSettled(): boolean {
		return this.choreo.settled;
	}

	seatConfigs(): readonly AiSeatConfig[] {
		return this.aiSeatConfigs;
	}

	aiRngStream(): (() => number) | null {
		return this.aiRng?.rng ?? null;
	}

	/** Execute one action decided by the pure engine (ai.ts) — no human guard here;
	 * the controller only runs while `aiActive` and re-validates state every beat.
	 * The action→transition mapping lives in ./ai-bridge (exhaustive over AiAction). */
	aiExecute(action: AiAction): void {
		const beforeAuction = this.state?.auction;
		executeAiAction(
			{
				roll: () => this.rollInternal(),
				endTurn: () => this.endTurnInternal(),
				transition: (run, sfx) => this.actInternal(run, sfx),
			},
			action,
		);
		if (action.kind === "auction-bid" || action.kind === "auction-drop") {
			this.m7.auctionCues(beforeAuction);
		}
	}
}

export const game = new GameStore();
