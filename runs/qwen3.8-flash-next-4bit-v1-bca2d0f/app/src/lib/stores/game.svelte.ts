/**
 * Reactive session wrapper: the only place the UI talks to the headless engine.
 *
 * The session owns the two random sources a match needs — the dice and the two
 * card piles — so a Playwright run can inject a scripted session and still
 * exercise the *real* components, while a normal browser session plays on real
 * randomness. Both sources live here rather than in the components, which is
 * what keeps the dice, the dealt planets and the drawn cards reproducible from a
 * single seed.
 */

import {
	type AudioHub,
	dealSounds,
	defaultAudioHub,
	flightSounds,
	type SfxId,
} from "$lib/audio/sfx";
import { holdsCard, THRUSTERS_ID } from "$lib/engine/cards";
import {
	answerDesk,
	answerTakeover,
	buyProperty,
	createGame,
	declareBankruptcy,
	declineOffer,
	endTurn,
	payFuelEscape,
	rollDiceAndMove,
	upgrade,
	useThrusters,
} from "$lib/engine/game";
import { mulberry32, scriptRng } from "$lib/engine/rng";
import type {
	DiceRoll,
	GameState,
	ModifierConfig,
	PlayerCount,
	Rng,
	Ship,
	ShipClass,
	ShipHue,
} from "$lib/engine/types";
import { defaultPersistence, type Persistence } from "./persist";

/** `sessionStorage` key an automated run can use to replay a whole match. */
export const SESSION_SEED_KEY = "space-monopoly:session";

/** Milliseconds between the sounds of one turn-report (see `sfx.ts`). */
const SOUND_GAP_MS = 70;

/** Everything the setup screen (or a test harness) decides before the die moves. */
export interface MatchConfig {
	readonly playerCount: PlayerCount;
	readonly names?: readonly string[];
	readonly hues?: readonly ShipHue[];
	readonly shipClasses?: readonly ShipClass[];
	readonly modifiers?: Partial<ModifierConfig>;
}

/**
 * How a run hands the dice and the card piles to the engine. `script` and `seed`
 * both replay identically, which is what keeps the browser suite deterministic; a
 * `random` session is genuinely different on every reload.
 */
export type DiceSource = "script" | "seed" | "random";

/**
 * How a run is seeded: `{ seed }`/`{ script }` for the dice, `{ deckSeed }` for the piles.
 * `persistence: null` switches the auto-save off (a seeded or scripted replay is
 * already reproducible, so it has nothing to keep); `resume` and `audio` are for
 * harnesses that want to script those too.
 */
export type SessionSource = {
	playerCount?: PlayerCount;
	seed?: number;
	script?: readonly number[];
	deckSeed?: number;
	modifiers?: Partial<ModifierConfig>;
	persistence?: Persistence | null;
	audio?: AudioHub;
};

/** One draw pile, as a save file or test harness would describe it. */
export interface DeckSource {
	readonly id: "anomaly" | "transmission";
	readonly cards: readonly string[];
	readonly used: readonly string[];
}

export class GameSession {
	#seed: number;
	#source: DiceSource;
	#dice: Rng;
	#shuffle: Rng;
	#config: MatchConfig;
	/** How many matches this session has dealt, so a replay never reuses a deal. */
	#match = 0;
	/** The turn this session started on, which is how `rolled` knows a stale roll. */
	#turn = 1;
	/** The shared sound hub; silent by default, never missing. */
	#audio: AudioHub;
	/** The auto-save shelf, or `undefined` while persistence is switched off. */
	#shelf: Persistence | undefined;
	#resumed = false;

	/**
	 * The whole match lives in one `$state.raw` value: the engine never mutates
	 * in place, so the UI only has to swap this reference for the board, the
	 * radar and the HUD to redraw together.
	 */
	state = $state.raw<GameState>(createGame(4));

	constructor(options: SessionSource = {}) {
		this.#seed = (options.seed ?? Date.now()) >>> 0;
		this.#source = options.script ? "script" : options.seed === undefined ? "random" : "seed";
		this.#dice = options.script ? scriptRng(options.script) : mulberry32(this.#seed);
		this.#shuffle = mulberry32((options.deckSeed ?? this.#seed) >>> 0);
		this.#audio = options.audio ?? defaultAudioHub();
		// A deterministic replay (a scripted or seeded session) is already
		// reproducible from its seed, so it never touches the auto-save shelf;
		// that also keeps the browser suite from scribbling over a real save.
		this.#shelf =
			options.persistence === null
				? undefined
				: (options.persistence ?? (this.#source === "random" ? defaultPersistence() : undefined));
		this.#config = {
			playerCount: options.playerCount ?? 4,
			modifiers: options.modifiers,
		};
		this.#turn = 1;

		const saved = this.#shelf?.read();
		if (saved !== undefined && saved !== null) {
			// A reload with a match in progress resumes exactly where the tab
			// died — same round, same seats, same pending offer. A save this
			// build cannot drive (wrong schema, wrong board, junk JSON) was
			// already dropped by `persist.ts`, and the setup console opens.
			this.#resumed = true;
			this.#turn = saved.turn;
			this.state = saved;
			return;
		}

		this.state = createGame(options.playerCount ?? 4, {
			modifiers: options.modifiers,
			rng: this.#shuffle,
		});
	}

	/** True when this session woke up on an auto-saved match instead of a new one. */
	get resumed(): boolean {
		return this.#resumed;
	}

	/** The sound hub every turn-report is played through (may be silent). */
	get audio(): AudioHub {
		return this.#audio;
	}

	/**
	 * Swap in the next state, then keep the two promises a browser-side
	 * transition owes: the auto-save is rewritten (and dropped once a match
	 * finishes) and whatever the turn sounded like is played. Pure data in,
	 * pure data out — the engine itself still hears and sees nothing.
	 */
	#set(next: GameState, sounds: readonly SfxId[] = []): void {
		this.state = next;
		this.#autoSave(next);
		if (sounds.length > 0) this.#audio.sequence(sounds, SOUND_GAP_MS);
	}

	#autoSave(next: GameState): void {
		const shelf = this.#shelf;
		if (shelf === undefined) return;
		if (next.result !== null) shelf.clear();
		else shelf.write(next);
	}

	/** Play a cascade the length of a handover pause (see `sfx.ts`). */
	#fx(sounds: readonly SfxId[]): void {
		if (sounds.length > 0) this.#audio.sequence(sounds, SOUND_GAP_MS);
	}

	/** The seed behind the current match (used by balance simulations). */
	get seed(): number {
		return this.#seed;
	}

	/** Where this session's randomness comes from (`script`/`seed`/`random`). */
	get source(): DiceSource {
		return this.#source;
	}

	/** What the match was configured with, so a replay can repeat it exactly. */
	get config(): MatchConfig {
		return this.#config;
	}

	/**
	 * True when the harness handed this session a ready-made match: its crews and
	 * piles are already dealt, so it belongs on the board, not on the setup
	 * console (which is where a real visitor starts instead).
	 */
	get skippedSetup(): boolean {
		return this.#source !== "random";
	}

	/** The roll that is waiting to be spent, or `null` before the first roll. */
	get dice(): DiceRoll | null {
		return this.state.lastRoll;
	}

	/** True once this turn's roll has been spent (the die is still in hand). */
	get rolled(): boolean {
		if (this.state.lastRoll === null) return false;
		// A roll left unanswered at the end of a turn is *that* crew's roll, not
		// this one's; `endTurn` hands the die on, and a new pilot never inherits
		// an old pilot's debt.
		return this.state.turn === this.#turn;
	}

	/** The space the acting crew landed on (`null` while the die is cold). */
	get landed(): number | null {
		return this.state.lastRoll === null ? null : (this.activeShip?.position ?? null);
	}

	/** The ship whose turn it is. */
	get activeShip(): Ship | undefined {
		return this.state.players[this.state.currentPlayerIndex];
	}

	/** The crew that last flew, and has not handed the die on yet. */
	get flyer(): Ship | undefined {
		return this.state.players.find((ship) => ship.path !== null);
	}

	/** True while the turn still accepts a roll. */
	get awaitingRoll(): boolean {
		return this.state.phase === "awaiting-roll";
	}

	/** The card this turn drew (the HUD shows it in a Dialog). */
	get drawnCard(): GameState["lastCard"] {
		return this.state.lastCard;
	}

	/** Rolls the dice and resolves the whole turn (movement, warp, grant, card). */
	roll(): void {
		if (!this.awaitingRoll || this.activeShip?.bankrupt) return;

		const seat = this.state.currentPlayerIndex;
		const moved = rollDiceAndMove(this.state, this.#dice);
		this.#set(moved);

		// The flight that just happened is what the ears get: dice rattle,
		// step blips, and the odd whoosh or chime along the way.
		const ship = moved.players[seat];
		if (ship !== undefined) {
			this.#fx(flightSounds(ship.path, ship.inBlackHole && ship.path === null));
		}
	}

	/**
	 * Answer whatever the deck is currently showing. A Buy, Takeover or Build
	 * offer is taken (money leaves the hold, the deed or the build tier changes
	 * hands); the liquidation desk is *settled*: the crew sells and mortgages as
	 * fast as the desk allows and pays the landlord whatever it can still cover.
	 */
	resolve(): void {
		const deal = this.state.decision;
		if (deal === null) return;

		if (deal.kind !== "victory") this.#fx(dealSounds(deal.kind));

		if (deal.kind === "purchase") this.#set(buyProperty(this.state));
		else if (deal.kind === "takeover") this.#set(answerTakeover(this.state));
		else if (deal.kind === "build") this.#set(upgrade(this.state, deal.tier));
		else this.#set(answerDesk(this.state));
	}

	/** Buys the active ship out of the Event Horizon for `fuelEscapeCost` CR. */
	payFuel(): void {
		if (!this.awaitingRoll) return;
		this.#set(payFuelEscape(this.state));
	}

	/** Burns the kept Escape Thrusters card, if the trapped crew happens to hold one. */
	thrusters(): void {
		if (!this.awaitingRoll) return;
		this.#set(useThrusters(this.state));
	}

	/** Decline the pending offer; the die stays put until the turn ends. */
	pass(): void {
		this.#set(declineOffer(this.state));
	}

	/**
	 * Hand the match up: the active crew's credits go to whoever it owes (or to
	 * the bank) and its deeds return to open orbit, and the die moves past it for
	 * good — the fast way out when the liquidation desk is already out of options.
	 */
	giveUp(): void {
		this.#set(declareBankruptcy(this.state));
	}

	/**
	 * Ends the turn (and, with an unanswered desk open, settles that desk on the
	 * way out — nobody is ever left owing money between turns) and passes the die
	 * to the next crew that is still playing.
	 */
	handOver(): void {
		this.#set(endTurn(this.state));
	}

	/** True while `playerId` still holds the Escape Thrusters card. */
	holdsThrusters(playerId: string): boolean {
		return holdsCard(this.state, playerId, THRUSTERS_ID);
	}

	/**
	 * Start a match from the setup screen (or from a replay). The dice source
	 * survives, so a scripted session keeps rolling the faces its harness scripted
	 * for it, while a fresh pair of card piles is dealt from the session's seed.
	 */
	startMatch(config: MatchConfig = this.#config): void {
		this.#config = config;
		this.#match += 1;
		this.#turn = 1;
		this.#shuffle = mulberry32((this.#seed + this.#match * 0x9e3779b9) >>> 0);
		this.#set(
			createGame(config.playerCount, {
				names: config.names,
				hues: config.hues,
				shipClasses: config.shipClasses,
				modifiers: config.modifiers,
				rng: this.#shuffle,
			}),
		);
	}

	/** Play the same match again: same crews, same modifiers, same card order. */
	replay(): void {
		this.startMatch(this.#config);
	}

	/**
	 * Start a fresh match with the *current* rules and crew size. The page decides
	 * where that lands the player — board or setup console — so this only deals.
	 */
	restart(playerCount: PlayerCount = this.state.players.length as PlayerCount): void {
		this.startMatch({ ...this.#config, playerCount: playerCount });
	}
}

/** Build a session. `seed`/`script` keep a run reproducible. */
export function createGameSession(options: SessionSource = {}): GameSession {
	return new GameSession(options);
}

/**
 * The session this page should play with. An automated run can hand one over
 * through `sessionStorage` (a dice script, or a fixed seed) or directly, which
 * keeps the browser tests deterministic without shipping a test-only code path.
 */
export function readHandedSession(): GameSession | undefined {
	const injected = (globalThis as { __INITIAL_TEST_SESSION__?: GameSession })
		.__INITIAL_TEST_SESSION__;
	if (injected instanceof GameSession) return injected;

	try {
		const handed = sessionStorage.getItem(SESSION_SEED_KEY);
		if (handed === null) return undefined;
		const source: SessionSource = JSON.parse(handed) as SessionSource;
		return createGameSession(source);
	} catch {
		// Private browsing can deny sessionStorage; real randomness still works.
		return undefined;
	}
}
