import { type SfxName, sfx } from "$lib/audio/sfx";
import { declareBankruptcy } from "$lib/engine/actions";
import { normalizeSeatConfig } from "$lib/engine/ai";
import { getSpace } from "$lib/engine/board";
import { PRESSURE_START_ROUND, pressureMultiplier } from "$lib/engine/economy";
import type { GameEvent, TransitionResult } from "$lib/engine/events";
import { createGame, endTurn } from "$lib/engine/game";
import type {
	AiProfile,
	GameState,
	Player,
	PlayerCount,
	PropertyRecord,
	SeatController,
	StartOptions,
} from "$lib/engine/types";
import {
	activeSeatIsAi,
	crewHasAi,
	endGate,
	fuelGate,
	rollGate,
	tradeGate,
} from "$lib/stores/game-gates";
import { TestSeams } from "$lib/stores/game-seams";
import type { Handoff, MoveRecord, PendingPrompt } from "$lib/stores/game-types";
import {
	acceptTakeoverTurn,
	buildUpgradeTurn,
	burnFuelTurn,
	buyTurn,
	continueCardTurn,
	declineTakeoverTurn,
	mortgageTurn,
	passTurn,
	rollTurn,
	sellUpgradeTurn,
	settleTurn,
	skipUpgradeTurn,
} from "$lib/stores/game-verbs.svelte";
import { describeEvent, LOG_LIMIT } from "$lib/stores/log";
import { tradeForm } from "$lib/stores/negotiation.svelte";
import {
	boundedLog,
	browserStorage,
	clearSave,
	loadSave,
	SAVE_VERSION,
	type SaveEnvelope,
	writeSave,
} from "$lib/stores/persistence";
import { normalizeShips } from "$lib/stores/roster";
import { applySetupSeam } from "$lib/stores/setup-seam";

// View-layer state types live in game-types.ts (LOC ratchet); re-exported so
// the store's public surface is unchanged.
export type { Handoff, MoveRecord, PendingPrompt };
// QA-1 (M5): hull normalization lives in roster.ts (LOC ratchet); re-exported
// here so the store's public surface is unchanged.
export { normalizeShips };

/**
 * Svelte 5 runes store wrapping the pure engine. This is the view layer:
 * engine state settles synchronously here, and components animate toward it.
 *
 * Milestone 8 decomposition (LOC ratchet): the store keeps match state,
 * lifecycle, persistence, and the public seams the action layer rides on.
 * Cohesive leaves moved out — turn/economy verbs to `game-verbs.svelte.ts`,
 * turn-gate predicates to `game-gates.ts`, and the `?dice=`/`?cards=`/`?setup=`
 * test seams to `game-seams.ts` (each seam owns its own stream, so forcing dice
 * never perturbs card draws). Auction & trade verbs live in `negotiation.svelte.ts`.
 *
 * Milestone 4: every transition auto-saves to localStorage (see
 * `persistence.ts`); `savedMatch` / `resume()` / `discardSave()` drive the
 * Setup screen's Resume prompt, and `#sfx` fires the synthesized audio.
 */

export class GameStore {
	state = $state<GameState | null>(null);
	lastMove = $state<MoveRecord | null>(null);
	log = $state<string[]>([]);
	/** Landing decision awaiting the player (buy / upgrade / card / takeover). */
	prompt = $state<PendingPrompt | null>(null);
	/** Turn-handoff beacon for the hotseat banner. */
	handoff = $state<Handoff | null>(null);
	/** Count of in-flight token animations (settled seam for the view). */
	animations = $state(0);
	/** The resumable save loaded from storage, or null (Milestone 4). */
	savedMatch = $state<SaveEnvelope | null>(null);
	/** Persistent mute flag for synthesized SFX (Milestone 4). */
	muted = $state(sfx.muted);
	/**
	 * Milestone 6 seat roster: per-seat controller + AI profile, normalized to
	 * the crew size at start()/resume(). Pure data — rides the REV-1 rematch
	 * cache and the v2 save envelope.
	 */
	controllers = $state<readonly SeatController[]>([]);
	aiProfiles = $state<readonly AiProfile[]>([]);
	/**
	 * Bumped on every match lifecycle change (start/quit/resume/load/victory).
	 * The AI controller watches it to cancel pending work — a stale timer can
	 * never dispatch into a different match.
	 */
	generation = $state(0);

	/** Query-param test seams (dice / cards / setup); per-instance streams. */
	readonly seams = new TestSeams();
	#playerCount: PlayerCount = 2;
	/** Last StartOptions — Rematch must replay the same roster/modifiers. */
	#lastOptions: StartOptions | null = null;

	constructor() {
		this.loadSaved();
	}

	/** The player whose turn it is, or null outside a match. */
	get active(): Player | null {
		return this.state ? this.state.players[this.state.currentPlayerIndex] : null;
	}

	/** True when the active player may roll this turn. */
	get canRoll(): boolean {
		return rollGate(this.state, this.prompt);
	}

	/** True when the turn may be ended (no pending decision or debt). */
	get canEnd(): boolean {
		return endGate(this.state, this.prompt);
	}

	/**
	 * True when the active pilot may open a Trade Offer (M7): before rolling,
	 * solvent, and with no auction or other offer in flight. The recipient may
	 * be Human or AI; AI pilots evaluate, they never propose.
	 */
	get canTrade(): boolean {
		return tradeGate(this.state);
	}

	/** True when a manual fuel escape is offered before rolling. */
	get canFuel(): boolean {
		return fuelGate(this.state, this.active);
	}

	/** The active seat's controller type ("human" when no match is running). */
	get activeIsAi(): boolean {
		return activeSeatIsAi(this.state, this.controllers);
	}

	/** True when at least one seat in the current match is an AI Pilot. */
	get hasAi(): boolean {
		return crewHasAi(this.controllers);
	}

	/** Controller type for one seat (defensive: unknown seats read as Human). */
	controllerOf(seat: number): SeatController {
		return this.controllers[seat] ?? "human";
	}

	/** AI profile for one seat (defensive: unknown seats read as Conservative). */
	profileOf(seat: number): AiProfile {
		return this.aiProfiles[seat] ?? "conservative";
	}

	/** Properties owned by a player, as [spaceIndex, record] pairs. */
	ownedBy(playerId: number): Array<[number, PropertyRecord]> {
		const ownership = this.state?.ownership;
		if (!ownership) return [];
		return Object.entries(ownership)
			.filter(([, record]) => record.ownerId === playerId)
			.map(([key, record]) => [Number(key), record] as [number, PropertyRecord]);
	}

	/** Re-reads the save from storage (app init; tests stub storage first). */
	loadSaved(): void {
		this.savedMatch = loadSave(browserStorage());
		this.#bumpGeneration();
	}

	start(playerCount: PlayerCount, opts: StartOptions = {}): void {
		this.#playerCount = playerCount;
		tradeForm.open = false;
		// QA-1 (M5 round 1): hull colors must be unique per crew — duplicates
		// render pixel-identical tokens. Normalize before createGame and cache
		// the normalized roster so rematch replays unique hulls too.
		const ships = normalizeShips(opts.ships, playerCount);
		this.#lastOptions = ships === undefined ? opts : { ...opts, ships };
		// Milestone 6: normalize the seat roster (missing seats default Human).
		const seats = normalizeSeatConfig(opts.controllers, opts.aiProfiles, playerCount);
		this.controllers = seats.controllers;
		this.aiProfiles = seats.aiProfiles;
		this.#lastOptions = { ...this.#lastOptions, ...seats };
		// Decks and Quick Start deals share one dedicated rng stream — never the
		// dice seam, so forced dice in tests cannot perturb card draws.
		let state = createGame(playerCount, { ...opts, ships, dealRng: Math.random });
		const seam = this.seams.readSetupSeam();
		if (seam) state = applySetupSeam(state, seam);
		this.state = state;
		this.prompt = null;
		this.lastMove = null;
		this.log = [`Mission start — ${playerCount} ships docked at Earth.`];
		if (state.modifiers.quickStart) {
			this.pushLog(
				state.players.map((p) => {
					const worlds = Object.entries(state.ownership)
						.filter(([, record]) => record.ownerId === p.id)
						.map(([key]) => getSpace(Number(key)).name);
					return `Quick Start — ${p.name} begins with ${worlds.join(" & ")}`;
				}),
			);
		}
		this.#bumpHandoff(state);
		this.#bumpGeneration();
		this.persist();
	}

	/**
	 * Restarts a match with the same crew, roster, and modifiers (Victory modal
	 * → Rematch). The cached StartOptions from the last start() are replayed —
	 * rematch must never silently reset names, ships, or Fast-Pace Modifiers.
	 */
	rematch(): void {
		this.start(this.#playerCount, this.#lastOptions ?? {});
	}

	/** Restores the saved match (Setup screen → Resume Game). */
	resume(): void {
		const saved = this.savedMatch;
		if (saved === null || saved.state.phase !== "playing") return;
		this.#playerCount = saved.playerCount;
		// REV-1 contract: the cached roster travels with the save so a resumed
		// match's Rematch still replays its names, ships, and modifiers.
		this.#lastOptions = saved.startOptions;
		// Milestone 6: seat roster rides the v2 envelope; migration guarantees
		// the fields, but normalize defensively for hand-crafted saves.
		const seats = normalizeSeatConfig(
			saved.startOptions?.controllers,
			saved.startOptions?.aiProfiles,
			saved.playerCount,
		);
		this.controllers = seats.controllers;
		this.aiProfiles = seats.aiProfiles;
		this.state = saved.state;
		this.prompt = saved.prompt;
		this.log = [...saved.log];
		this.lastMove = null;
		this.animations = 0;
		this.savedMatch = null;
		this.#bumpHandoff(saved.state);
		this.#bumpGeneration();
	}

	/** Discards the saved match (Start New Game / quit / victory). */
	discardSave(): void {
		clearSave(browserStorage());
		this.savedMatch = null;
	}

	/** Toggles synthesized SFX mute and persists the flag (Milestone 4). */
	toggleMuted(): void {
		this.muted = !this.muted;
		sfx.setMuted(this.muted);
	}

	/** Leaves the match and returns to the Setup screen. */
	quit(): void {
		this.state = null;
		this.prompt = null;
		this.lastMove = null;
		this.log = [];
		this.handoff = null;
		this.controllers = [];
		this.aiProfiles = [];
		tradeForm.open = false;
		this.#bumpGeneration();
		this.discardSave();
	}

	// ---- Turn & economy verbs (bodies live in game-verbs.svelte.ts) ----

	roll(): void {
		rollTurn(this);
	}
	continueCard(): void {
		continueCardTurn(this);
	}
	acceptTakeover(): void {
		acceptTakeoverTurn(this);
	}
	declineTakeover(): void {
		declineTakeoverTurn(this);
	}
	burnFuel(): void {
		burnFuelTurn(this);
	}
	buy(): void {
		buyTurn(this);
	}
	pass(): void {
		passTurn(this);
	}
	buildUpgrade(): void {
		buildUpgradeTurn(this);
	}
	skipUpgrade(): void {
		skipUpgradeTurn(this);
	}
	sellUpgrade(index: number): void {
		sellUpgradeTurn(this, index);
	}
	mortgage(index: number): void {
		mortgageTurn(this, index);
	}
	settle(): void {
		settleTurn(this);
	}

	/** Advances to the next solvent player (only after a roll, nothing pending). */
	advance(): void {
		const state = this.state;
		if (!state || !this.canEnd) return;
		this.#endTurn(state);
	}

	/** Liquidation: declares bankruptcy, then passes the turn unless it ended. */
	bankrupt(): void {
		const state = this.state;
		if (!state || state.debt === null) return;
		const result = declareBankruptcy(state);
		this.state = result.state;
		this.pushEvents(result.events);
		if (result.state.phase === "playing") this.#endTurn(result.state);
		else {
			this.#bumpGeneration();
			this.persist();
		}
	}

	beginAnimation(): void {
		this.animations += 1;
	}

	endAnimation(): void {
		this.animations = Math.max(0, this.animations - 1);
	}

	/**
	 * Public commit seam (M7): negotiation verbs settle engine transitions
	 * through here so events, state, and autosave behave like core turn verbs.
	 */
	commit(result: TransitionResult): void {
		this.pushEvents(result.events);
		this.state = result.state;
		this.persist();
	}

	/** Public SFX seam — audio must never break gameplay. */
	playSfx(name: SfxName): void {
		this.#sfx(name);
	}

	// ---- Public seams for the action layer (game-verbs / negotiation) ----

	pushLog(lines: string[]): void {
		if (lines.length === 0) return;
		this.log = [...this.log, ...lines].slice(-LOG_LIMIT);
	}

	pushEvents(events: readonly GameEvent[]): void {
		if (events.length === 0) return;
		const lines = events
			.map((event) => describeEvent(event, (id) => this.nameOf(id)))
			.filter((line): line is string => line !== null);
		this.pushLog(lines);
	}

	nameOf(id: number): string {
		return this.state?.players[id]?.name ?? `Player ${id + 1}`;
	}

	/** Ends the turn, logs round-limit/victory events, and re-bumps the handoff. */
	#endTurn(state: GameState): void {
		const result = endTurn(state);
		this.state = result.state;
		this.pushEvents(result.events);
		// Transparent escalation cue: announce the round Sector Pressure begins.
		if (result.state.round === PRESSURE_START_ROUND && result.state.phase === "playing") {
			this.pushLog([
				`Sector Pressure rises — rents now ×${pressureMultiplier(result.state.round)} and climb every round`,
			]);
		}
		if (result.state.phase === "playing") this.#bumpHandoff(result.state);
		else this.#bumpGeneration();
		this.persist();
	}

	/** Points the handoff beacon at the player whose turn just began. */
	#bumpHandoff(state: GameState): void {
		if (state.phase !== "playing") return;
		const player = state.players[state.currentPlayerIndex];
		if (!player) return;
		this.handoff = {
			nonce: (this.handoff?.nonce ?? 0) + 1,
			playerId: player.id,
			name: player.name,
		};
	}

	/** Invalidates any in-flight AI work (match lifecycle change, M6). */
	#bumpGeneration(): void {
		this.generation += 1;
	}

	/**
	 * Auto-save after every transition (Milestone 4). Only `playing` matches
	 * persist; victory (or no match) clears the save so a finished game never
	 * offers Resume. The envelope is re-validated inside `writeSave`, so seam
	 * garbage can never become a resumable save.
	 */
	persist(): void {
		const state = this.state;
		if (state === null || state.phase !== "playing") {
			this.discardSave();
			return;
		}
		writeSave(browserStorage(), {
			v: SAVE_VERSION,
			savedAt: Date.now(),
			playerCount: this.#playerCount,
			startOptions: this.#lastOptions,
			state,
			prompt: this.prompt,
			log: boundedLog(this.log),
		});
	}

	/** Fires a synthesized SFX; audio must never break gameplay. */
	#sfx(name: SfxName): void {
		try {
			sfx.play(name);
		} catch {
			/* A failed render is silent by design. */
		}
	}
}

export const game = new GameStore();
