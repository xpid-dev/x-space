import { resolveSeats, type SeatConfig } from "$lib/engine/ai";
import { BOARD_INDEX_MAP } from "$lib/engine/board";
import { useEscapeThrusters as engineUseEscapeThrusters } from "$lib/engine/cards";
import {
	buyProperty as engineBuyProperty,
	declareBankruptcy as engineDeclareBankruptcy,
	isBuyable as engineIsBuyable,
	mortgageProperty as engineMortgageProperty,
	sellAllUpgrades as engineSellAllUpgrades,
	takeoverProperty as engineTakeoverProperty,
	upgradeProperty as engineUpgradeProperty,
} from "$lib/engine/economy";
import {
	createGame,
	dealQuickStart as engineDealQuickStart,
	endTurn as engineEndTurn,
	payBlackHoleFuel as enginePayBlackHoleFuel,
	rollDiceAndMove as engineRollDiceAndMove,
} from "$lib/engine/game";
import { decideLanding, settleRent } from "$lib/engine/landing";
import {
	createSeededRng,
	type SeededRng,
	SUB_TAG_CARDS,
	SUB_TAG_QUICK_START,
	subStreamSeed,
} from "$lib/engine/rng";
import type { GameState, Modifiers, PlayerCount } from "$lib/engine/types";
import { clearSave, loadSave, type SavePayload, writeSave } from "./save";

export type GamePhase = "setup" | "playing";

/** What the landing flow resolved to after the mover settles. */
export type LandingOutcome = "buy" | "upgrade" | "paid" | "unaffordable" | "hostile" | "none";

/** What the Setup screen hands to a new match. */
export interface GameSetup {
	playerCount: PlayerCount;
	names: string[];
	colors: string[];
	icons: string[];
	modifiers: Modifiers;
	/** Per-seat controller meta (Human / AI Pilot) — view-layer, never engine state. */
	seats: SeatConfig[];
}

/** Mint an effective seed for a crypto-backed match start (view-layer helper). */
function cryptoSeed(): number {
	const cryptoObj = globalThis.crypto;
	if (cryptoObj?.getRandomValues) {
		const buf = new Uint32Array(1);
		cryptoObj.getRandomValues(buf);
		return buf[0];
	}
	// Non-crypto environment fallback (documented, best-effort): telemetry-only.
	return Math.floor(Math.random() * 0x100000000) >>> 0;
}

/**
 * Reactive wrapper around the pure engine.
 *
 * Every match is seeded — `?seed=`/`?credits=` seams are honored exactly like
 * before, otherwise a fresh crypto-backed seed is generated (shown in the
 * header badge so a match can be replayed via `?seed=`). Three independent
 * mulberry32 streams live under the store — dice, cards, quick-start — so
 * card draws and Quick Start dealing never consume the dice stream.
 *
 * Persistence (Milestone 4): the store writes a schema-validated payload to
 * localStorage after every state transition (winner-set matches are cleared,
 * never persisted) and restores it on the next load via the Resume prompt.
 * `resumeFromSave` rebuilds the three RNG streams from the persisted counters
 * and restores view-layer meta, so the match resumes byte-identically.
 */
class GameStore {
	phase = $state<GamePhase>("setup");
	state = $state<GameState | null>(null);
	seed = $state<number | null>(null);
	/** View-layer player meta (colors/icons) keyed by player index. */
	playerColors = $state<string[]>([]);
	playerIcons = $state<string[]>([]);
	/** Per-seat controller meta (Human / AI Pilot) keyed by player index. */
	seats = $state<SeatConfig[]>([]);
	/**
	 * Whether the active seat is an AI Pilot — a $state mirror of the active
	 * seat's kind so view-layer loops (the AI controller, board gating) can
	 * subscribe to the boundary without re-running on every state commit.
	 */
	activeSeatKind = $state<"human" | "ai" | null>(null);
	/** Valid save held by the Resume prompt (null when no save is pending). */
	pendingSave = $state<SavePayload | null>(null);

	#startingCredits: number[] | null = null;
	#diceRng: SeededRng = createSeededRng(0);
	#cardsRng: SeededRng = createSeededRng(0);
	#quickStartRng: SeededRng = createSeededRng(0);

	/**
	 * Parse the `?seed=<int>` / `?credits=<csv>` query params into the store
	 * (called once at mount). Credits are honored only next to a seed — the
	 * pairing keeps the seam explicit and off live-play paths.
	 */
	setSeedFromUrl(location: Location): void {
		const params = new URL(location.href).searchParams;
		const raw = params.get("seed");
		if (raw === null) {
			this.seed = null;
			this.#startingCredits = null;
			return;
		}
		const parsed = Number.parseInt(raw, 10);
		this.seed = Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
		if (this.seed === null) {
			this.#startingCredits = null;
			return;
		}
		const creditsRaw = params.get("credits");
		if (creditsRaw === null) {
			this.#startingCredits = null;
			return;
		}
		const credits = creditsRaw.split(",").map((part) => Number.parseInt(part.trim(), 10));
		this.#startingCredits =
			credits.length >= 2 &&
			credits.length <= 4 &&
			credits.every((c) => Number.isInteger(c) && c >= 0 && c < 1_000_000)
				? credits
				: null;
	}

	/**
	 * Load a persisted save (called once at mount). When a valid payload is
	 * found, it is held in `pendingSave` — the Resume prompt owns the decision.
	 */
	restorePersistedSave(): void {
		const payload = loadSave();
		this.pendingSave = payload;
	}

	/** Resume the pending save — rebuild RNGs and restore state. */
	resumeGame(): void {
		const payload = this.pendingSave;
		if (!payload) return;
		this.#restoreFromPayload(payload);
		this.pendingSave = null;
	}

	/** Abandon the pending save and start fresh from the Setup screen. */
	abandonSave(): void {
		clearSave();
		this.pendingSave = null;
		this.seed = null;
		this.#startingCredits = null;
		this.activeSeatKind = null;
	}

	/** Start a new match from the Setup screen. */
	startGame(setup: GameSetup): void {
		const effectiveSeed = this.seed ?? cryptoSeed();
		this.seed = effectiveSeed;

		this.#diceRng = createSeededRng(effectiveSeed);
		this.#cardsRng = createSeededRng(subStreamSeed(effectiveSeed, SUB_TAG_CARDS));
		this.#quickStartRng = createSeededRng(subStreamSeed(effectiveSeed, SUB_TAG_QUICK_START));

		const seats = resolveSeats(setup.seats, setup.playerCount);
		this.seats = seats;

		const credits = this.#startingCredits?.slice(0, setup.playerCount);
		const names = setup.names.slice(0, setup.playerCount).map((name, i) => {
			const trimmed = name.trim();
			if (trimmed) return name;
			// AI seats get a readable default callsign when unnamed.
			if (seats[i]?.kind === "ai") return `AI Pilot ${i + 1}`;
			return name;
		});
		let state = createGame(setup.playerCount, {
			credits: credits ?? undefined,
			names: names.length === setup.playerCount ? names : undefined,
			modifiers: setup.modifiers,
		});

		this.playerColors = setup.colors.slice(0, setup.playerCount);
		this.playerIcons = setup.icons.slice(0, setup.playerCount);

		if (setup.modifiers.quickStart) {
			state = engineDealQuickStart(state, this.#quickStartRng.rng);
		}

		this.phase = "playing";
		this.#commit(state);
	}

	roll(): void {
		const current = this.state;
		if (this.phase !== "playing" || !current) return;
		this.#commit(engineRollDiceAndMove(current, this.#diceRng.rng, this.#cardsRng.rng));
	}

	endTurn(): void {
		const current = this.state;
		if (this.phase !== "playing" || !current) return;
		this.#commit(engineEndTurn(current));
	}

	/** Free Black Hole exit by paying fuel. Returns true when the payment applied. */
	payFuel(): boolean {
		const current = this.state;
		if (this.phase !== "playing" || !current) return false;
		const next = enginePayBlackHoleFuel(current);
		if (next !== current) this.#commit(next);
		return next !== current;
	}

	/** Dismiss the card dialog — clears the pending card from engine state. */
	dismissCard(): void {
		const state = this.state;
		if (!state?.lastCard) return;
		this.#commit({ ...state, lastCard: null });
	}

	/** Free Black Hole exit using a held Escape Thrusters card. */
	useEscapeThrusters(): boolean {
		const state = this.state;
		if (!state) return false;
		const player = state.players[state.currentPlayerIndex];
		if (!player) return false;
		const next = engineUseEscapeThrusters(state, player.id);
		if (next !== state) this.#commit(next);
		return next !== state;
	}

	/**
	 * Settle the landing: resolve the on-landing outcome for the last move.
	 * The decision is shared with the headless simulation suite (engine/landing).
	 */
	settleLanding(allowHostile = true): LandingOutcome {
		const state = this.state;
		if (!state) return "none";
		const decision = decideLanding(state, allowHostile);
		if (decision.outcome !== "paid") return decision.outcome;
		const result = settleRent(state);
		if (!result.paid) return "unaffordable";
		this.#commit(result.state);
		return "paid";
	}

	/**
	 * Take over the space the last move landed on. Returns true when the
	 * takeover applied. Passive: no rent is owed once the takeover lands.
	 */
	takeoverLastSpace(): boolean {
		const state = this.state;
		if (!state) return false;
		const move = state.lastMove;
		if (!move) return false;
		const next = engineTakeoverProperty(state, move.to, state.currentPlayerIndex);
		if (next !== state) this.#commit(next);
		return next !== state;
	}

	/**
	 * Pass the takeover — fall back to the normal rent/liquidation flow.
	 * Reuses settleLanding's rent branch (single source of truth for rent).
	 */
	takeoverPass(): "paid" | "unaffordable" | "none" {
		const outcome = this.settleLanding(false);
		if (outcome === "paid" || outcome === "unaffordable") return outcome;
		return "none";
	}

	/** Buy the space the last move landed on. Returns true when the purchase applied. */
	buyLastSpace(): boolean {
		const state = this.state;
		if (!state) return false;
		const move = state.lastMove;
		if (!move) return false;
		const next = engineBuyProperty(state, move.to);
		if (next !== state) this.#commit(next);
		return next !== state;
	}

	/** Upgrade the space the last move landed on ("auto", "outpost", "starbase"). */
	upgradeLastSpace(kind: "auto" | "outpost" | "starbase"): boolean {
		const state = this.state;
		if (!state) return false;
		const move = state.lastMove;
		if (!move) return false;
		const next = engineUpgradeProperty(state, move.to, kind);
		if (next !== state) this.#commit(next);
		return next !== state;
	}

	/** Pay the rent due for the space the last move landed on (used by Liquidation). */
	payLandingRent(): boolean {
		const state = this.state;
		if (!state) return false;
		const move = state.lastMove;
		if (!move) return false;
		const space = BOARD_INDEX_MAP.get(move.to);
		if (!space || !engineIsBuyable(space)) return false;
		if (!state.ownership[move.to]) return false;
		const result = settleRent(state);
		if (!result.paid) return false;
		this.#commit(result.state);
		return true;
	}

	/** Sell every upgrade on an owned property for 50% back. */
	sellAllUpgradesAt(index: number): boolean {
		const state = this.state;
		if (!state) return false;
		const next = engineSellAllUpgrades(state, index);
		if (next !== state) this.#commit(next);
		return next !== state;
	}

	/** Mortgage an owned property (50% back). */
	mortgageAt(index: number): boolean {
		const state = this.state;
		if (!state) return false;
		const next = engineMortgageProperty(state, index);
		if (next !== state) this.#commit(next);
		return next !== state;
	}

	/** Declare bankruptcy for the active player (creditor picked by the engine). */
	declareBankruptcy(): boolean {
		const state = this.state;
		if (!state) return false;
		const next = engineDeclareBankruptcy(state);
		if (next !== state) this.#commit(next);
		return next !== state;
	}

	/** Abandon the match (New game) — clears the persisted save. */
	reset(): void {
		clearSave();
		this.state = null;
		this.seed = null;
		this.#startingCredits = null;
		this.#diceRng = createSeededRng(0);
		this.#cardsRng = createSeededRng(0);
		this.#quickStartRng = createSeededRng(0);
		this.playerColors = [];
		this.playerIcons = [];
		this.seats = [];
		this.activeSeatKind = null;
		this.pendingSave = null;
		this.phase = "setup";
	}

	/** Current active player (null outside a playing match). */
	get currentPlayer() {
		if (!this.state) return null;
		return this.state.players[this.state.currentPlayerIndex];
	}

	/** The active seat's controller (null outside a match). */
	get currentSeat(): SeatConfig | null {
		if (!this.state) return null;
		return this.seats[this.state.currentPlayerIndex] ?? null;
	}

	/** Is the currently active seat an AI Pilot? */
	get isAiTurn(): boolean {
		return this.currentSeat?.kind === "ai";
	}

	/* ── Persistence (private; never throws) ── */

	#commit(next: GameState | null): void {
		if (!next) return;
		if (next === this.state) return;
		this.state = next;
		this.activeSeatKind = this.#activeSeatKind(next);
		this.#persist();
	}

	#activeSeatKind(state: GameState): "human" | "ai" | null {
		if (state.winnerIndex !== null) return null;
		const seat = this.seats[state.currentPlayerIndex];
		return seat?.kind ?? "human";
	}

	#persist(): void {
		if (this.phase !== "playing" || !this.state) return;
		if (this.state.winnerIndex !== null) {
			// A finished match is never resumable — clear the save.
			clearSave();
			return;
		}
		const seed = this.seed ?? 0;
		writeSave({
			saveVersion: 2,
			savedAt: Date.now(),
			seed,
			state: this.state,
			rngState: {
				dice: this.#diceRng.getState(),
				cards: this.#cardsRng.getState(),
				quickStart: this.#quickStartRng.getState(),
			},
			playerColors: this.playerColors,
			playerIcons: this.playerIcons,
			seats: this.seats.slice(0, this.state.players.length),
		});
	}

	/** Rebuild RNG streams from a persisted payload and restore the match. */
	#restoreFromPayload(payload: SavePayload): void {
		this.seed = payload.seed;
		this.#diceRng = createSeededRng(payload.seed);
		this.#cardsRng = createSeededRng(subStreamSeed(payload.seed, SUB_TAG_CARDS));
		this.#quickStartRng = createSeededRng(subStreamSeed(payload.seed, SUB_TAG_QUICK_START));
		this.#diceRng.restore(payload.rngState.dice);
		this.#cardsRng.restore(payload.rngState.cards);
		this.#quickStartRng.restore(payload.rngState.quickStart);
		this.state = payload.state;
		this.playerColors = payload.playerColors;
		this.playerIcons = payload.playerIcons;
		this.seats = resolveSeats(payload.seats, payload.state.players.length);
		this.activeSeatKind = this.#activeSeatKind(payload.state);
		this.#startingCredits = null;
		this.phase = "playing";
		this.#persist();
	}
}

export const gameStore = new GameStore();
