/**
 * Headless movement engine — pure, synchronous, immutable state transitions.
 *
 * No Svelte, no DOM, no globals. Every transition returns a NEW GameState;
 * inputs are never mutated. Dice are rolled internally via Math.random, or a
 * roll can be injected for deterministic tests/E2E (view-layer seam).
 *
 * Milestone 1 rule decisions (documented per docs/ENGINEERING.md §1):
 * - Starting credits: 1500. Earth (GO) grant: +200 when passing or landing 0.
 * - Wormholes: landing on 7 warps to 21; landing on 21 warps to 7 and the
 *   Beta→Alpha hop crosses Earth, paying +200. Warp resolves exactly once.
 * - Black Hole: landing on 14 traps (blackHoleTurns = 0). Trapped turns:
 *   doubles free the ship and move it; otherwise blackHoleTurns increments;
 *   fuel may be paid manually at any time, and auto-pay fires on the 3rd
 *   trapped turn (ship stays on 14). A doubles-escape from 14 can never
 *   land back on 14 (doubles totals 2–12 → destinations 16–26).
 * - Doubles on a normal turn grant no extra roll in M1 (no speculative
 *   Monopoly doubles economy).
 *
 * Milestone 7 additions:
 * - Orbital Auctions (auction.ts): passing on an unclaimed Planet/Galaxy —
 *   or being unable to afford it — opens a bid/drop auction among the solvent
 *   pilots; every turn action is guarded while the gavel is raised.
 * - Direct Asset Trading (trade.ts): credits, bare unmortgaged holdings, and
 *   Escape Thrusters change hands atomically; offers are envelope state.
 *
 * Milestone 3 additions:
 * - Card spaces draw inside rollDiceAndMove (cards.ts); the settled facts
 *   of every roll live on `lastRoll` so the view never re-derives them.
 * - Escape Thrusters burn for a free Black Hole release on the manual and
 *   auto-pay paths (doubles escape is free anyway and keeps the card).
 * - Fast-Pace Modifiers: Quick Start deals 2 unowned planets per pilot;
 *   Turn Limit ends the match after TURN_LIMIT_ROUNDS by net worth.
 */
import { BOARD, BOARD_SIZE, spaceAt } from "./board";
import { consumeEscapeThruster, drawCard, freshDecks, hasEscapeThrusters, shuffle } from "./cards";
import {
	appendLog,
	assertPlayable,
	type LandingDecision,
	netWorth,
	PRESSURE_START_ROUND,
	PRESSURE_STEP,
	payRent,
	replacePlayer,
	resolveLanding,
} from "./economy";
import type {
	DiceRoll,
	GameConfig,
	GameState,
	LiquidationDemand,
	Player,
	PlayerCount,
	RollOutcome,
	SpeedModifiers,
} from "./types";

export const START_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const BLACK_HOLE_INDEX = 14;
export const WORMHOLE_ALPHA_INDEX = 7;
export const WORMHOLE_BETA_INDEX = 21;
/** Wormholes warp the ship forward by half the board. */
export const WORMHOLE_HOP = BOARD_SIZE / 2;
/** Fuel credits charged for an early (manual or auto) Black Hole escape. */
export const BLACK_HOLE_FUEL_COST = 100;
/** The 3rd consecutive trapped turn (non-doubles) triggers auto-pay. */
export const BLACK_HOLE_MAX_TURNS = 3;
/** Turn Limit modifier: the match ends when this many rounds complete. */
export const TURN_LIMIT_ROUNDS = 20;

/** Modifiers are always opt-in — nothing flips on by default. */
export const DEFAULT_MODIFIERS: SpeedModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

const PILOT_NAMES: readonly string[] = ["Nova", "Orion", "Lyra", "Vega"];

export function isDoubles(roll: DiceRoll): boolean {
	return roll[0] === roll[1];
}

/** The player whose turn it is. */
export function activePlayer(state: GameState): Player {
	return state.players[state.currentPlayerIndex];
}

function assertValidRoll(roll: DiceRoll): void {
	const [d1, d2] = roll;
	for (const die of [d1, d2]) {
		if (!Number.isInteger(die) || die < 1 || die > 6) {
			throw new Error(`Invalid dice roll [${d1}, ${d2}]: each die must be an integer 1–6.`);
		}
	}
}

/**
 * Initializes a match. Accepts the Milestone 1/2 player-count shorthand or a
 * full Milestone 3 GameConfig (custom names/colors/icons + modifiers).
 * @param rng injectable RNG for shuffles/deals (deterministic tests)
 */
export function createGame(
	config: GameConfig | PlayerCount,
	rng: () => number = Math.random,
): GameState {
	const modifiers = typeof config === "number" ? DEFAULT_MODIFIERS : config.modifiers;
	let players: Player[];
	if (typeof config === "number") {
		if (config !== 2 && config !== 3 && config !== 4) {
			throw new Error(`Unsupported player count: ${config}`);
		}
		players = [];
		for (let i = 0; i < config; i += 1) {
			players.push({
				id: i,
				name: PILOT_NAMES[i],
				credits: START_CREDITS,
				position: 0,
				inBlackHole: false,
				blackHoleTurns: 0,
				isEliminated: false,
				color: "",
				icon: "",
				heldCards: [],
				controller: "human",
				aiProfile: "conservative",
			});
		}
	} else {
		if (config.players.length < 2 || config.players.length > 4) {
			throw new Error(`Unsupported player count: ${config.players.length}`);
		}
		players = config.players.map((setup, i) => ({
			id: i,
			name: setup.name,
			credits: START_CREDITS,
			position: 0,
			inBlackHole: false,
			blackHoleTurns: 0,
			isEliminated: false,
			color: setup.color,
			icon: setup.icon,
			heldCards: [],
			controller: setup.controller ?? "human",
			aiProfile: setup.aiProfile ?? "conservative",
		}));
	}
	let state: GameState = {
		players,
		currentPlayerIndex: 0,
		dice: null,
		turnCount: 0,
		owners: {},
		upgrades: {},
		mortgaged: {},
		log: [],
		liquidation: null,
		winner: null,
		decks: freshDecks(rng),
		modifiers,
		round: 0,
		lastRoll: null,
		auction: null,
	};
	if (modifiers.quickStart) state = dealQuickStart(state, rng);
	return state;
}

/**
 * Quick Start modifier: deal 2 random UNOWNED planets (galaxies excluded)
 * to each pilot, round-robin from a shuffled pool. Credits are untouched —
 * the deal is a head start, not a subsidy.
 */
function dealQuickStart(state: GameState, rng: () => number): GameState {
	const pool = BOARD.filter((space) => space.kind === "property").map((space) => space.index);
	const shuffled = shuffle(pool, rng);
	const count = state.players.length;
	const owners: Record<number, number> = { ...state.owners };
	let next = state;
	for (let i = 0; i < count; i += 1) {
		// Round-robin: seat i takes the i-th and (count+i)-th card of the pool.
		const hand = [shuffled[i], shuffled[count + i]];
		for (const index of hand) owners[index] = i;
		next = { ...next, owners };
		next = appendLog(
			next,
			i,
			`Quick Start: ${state.players[i].name} begins with ${hand
				.map((index) => spaceAt(index).name)
				.join(" & ")}.`,
		);
	}
	return next;
}

/** Rolls 2d6. Kept separate so callers can inject deterministic rolls/RNGs. */
export function rollDice(rng: () => number = Math.random): DiceRoll {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
}

/**
 * Advances the active player one step per pip with all landing effects.
 * @param state current state (never mutated)
 * @param injected optional deterministic roll; rolls 2d6 when omitted
 * @param rng dice + card-reshuffle RNG (deterministic simulations/tests)
 */
export function rollDiceAndMove(
	state: GameState,
	injected?: DiceRoll,
	rng: () => number = Math.random,
): GameState {
	assertPlayable(state);
	const roll = injected ?? rollDice(rng);
	assertValidRoll(roll);
	const withDice: GameState = { ...state, dice: roll };
	const player = activePlayer(withDice);
	return player.inBlackHole ? resolveTrappedTurn(withDice, rng) : resolveNormalTurn(withDice, rng);
}

/** The pure outcome of one landing settlement (shared by view + simulation). */
export interface SettledTurn {
	/** State after automatic settlements (rent paid, debts already open). */
	readonly state: GameState;
	/** The decision the view must present, or null when nothing remains. */
	readonly decision: LandingDecision | null;
	/** True when rent was paid automatically (copy comes from the log line). */
	readonly rentPaid: boolean;
}

/**
 * Applies the landing settlement sequence purely (M4): an open debt wins;
 * otherwise the landing decision is derived and rent pays automatically.
 * The view store AND the headless balance simulation both call this, so the
 * settlement ordering has one source of truth and can never diverge.
 */
export function settleTurn(state: GameState): SettledTurn {
	if (state.liquidation !== null) return { state, decision: null, rentPaid: false };
	const decision = resolveLanding(state);
	if (decision.kind === "rent") return { state: payRent(state), decision: null, rentPaid: true };
	return { state, decision: decision.kind === "none" ? null : decision, rentPaid: false };
}

/**
 * Pays fuel to escape the Black Hole early; the ship stays on space 14 and the
 * player may roll and move normally afterwards. Only valid for the active
 * player while trapped. When credits are short, the fuel becomes a liquidation
 * debt owed to the bank (null creditor) and the ship stays trapped until the
 * debt is settled.
 */
export function payFuelAndRelease(state: GameState): GameState {
	assertPlayable(state);
	const player = activePlayer(state);
	if (!player.inBlackHole) {
		throw new Error("Only a trapped player can pay fuel.");
	}
	if (state.liquidation !== null) {
		throw new Error("Settle the current debt first.");
	}
	// Escape Thrusters burn for a free release — no fuel, card discarded.
	if (hasEscapeThrusters(player)) {
		const freed = replacePlayer(state, state.currentPlayerIndex, {
			...player,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		const burned = consumeEscapeThruster(freed);
		return appendLog(
			burned,
			player.id,
			`${player.name} burned an Escape Thrusters card — free of the Event Horizon!`,
		);
	}
	if (player.credits >= BLACK_HOLE_FUEL_COST) {
		const freed = replacePlayer(state, state.currentPlayerIndex, {
			...player,
			credits: player.credits - BLACK_HOLE_FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		return appendLog(
			freed,
			player.id,
			`${player.name} paid ${BLACK_HOLE_FUEL_COST}₡ fuel and broke free.`,
		);
	}
	const demand: LiquidationDemand = {
		owed: BLACK_HOLE_FUEL_COST,
		creditorId: null,
		source: "fuel",
	};
	return appendLog(
		{ ...state, liquidation: demand },
		player.id,
		`${player.name} can't afford ${BLACK_HOLE_FUEL_COST}₡ fuel — liquidation!`,
	);
}

/**
 * Advances the turn to the next non-eliminated player, counting the turn.
 * Eliminated pilots are skipped cleanly (M2). A round completes when play
 * wraps past the last seat; with Turn Limit on, the match ends after
 * TURN_LIMIT_ROUNDS rounds with the highest net worth winning (ties →
 * lowest id). Throws once a winner exists — the view must never advance a
 * finished match.
 */
export function endTurn(state: GameState): GameState {
	if (state.winner !== null) throw new Error("The match is over.");
	const count = state.players.length;
	const current = state.currentPlayerIndex;
	let next = (current + 1) % count;
	let guard = 0;
	while (state.players[next].isEliminated && guard < count) {
		next = (next + 1) % count;
		guard += 1;
	}
	// A round completes when the seat order wraps back toward seat 0.
	const wrapped = next < current;
	const round = state.round + (wrapped ? 1 : 0);
	let next_state: GameState = {
		...state,
		currentPlayerIndex: next,
		turnCount: state.turnCount + 1,
		round,
	};
	// Sector Pressure kickoff (M4): announced the moment the escalation round
	// begins, so the rule is transparent in the activity log itself.
	if (wrapped && round === PRESSURE_START_ROUND) {
		next_state = appendLog(
			next_state,
			null,
			`Sector Pressure rises — every rent now climbs +${Math.round(PRESSURE_STEP * 100)}% per round.`,
		);
	}
	if (
		state.modifiers.turnLimit &&
		wrapped &&
		round >= TURN_LIMIT_ROUNDS &&
		next_state.winner === null
	) {
		next_state = decideByNetWorth(next_state);
	}
	return next_state;
}

/** Turn Limit verdict: highest net worth among survivors; ties → lowest id. */
function decideByNetWorth(state: GameState): GameState {
	const alive = state.players.filter((p) => !p.isEliminated);
	let best = alive[0];
	for (const player of alive) {
		if (netWorth(state, player.id) > netWorth(state, best.id)) best = player;
	}
	return appendLog(
		{ ...state, winner: best.id },
		best.id,
		`Round ${TURN_LIMIT_ROUNDS} complete — ${best.name} wins on net worth (${netWorth(state, best.id).toLocaleString("en-US")}₡)!`,
	);
}

function resolveNormalTurn(state: GameState, rng: () => number): GameState {
	const player = activePlayer(state);
	const roll = state.dice as DiceRoll;
	const total = roll[0] + roll[1];
	const start = player.position;
	const destination = (start + total) % BOARD_SIZE;

	// Earth grant: passing or landing on 0. A Beta warp can never coincide with
	// passing Earth (landing 21 requires start+total ≡ 21 (mod 28), and
	// start+total ≥ 28 would mean 49 — impossible with 2d6), so at most one
	// grant is ever paid per move.
	let credits = player.credits;
	if (start + total >= BOARD_SIZE) {
		credits += EARTH_GRANT;
	}

	let finalPosition = destination;
	let warpedTo: number | null = null;
	if (destination === WORMHOLE_ALPHA_INDEX || destination === WORMHOLE_BETA_INDEX) {
		finalPosition = (destination + WORMHOLE_HOP) % BOARD_SIZE;
		warpedTo = finalPosition;
		if (destination === WORMHOLE_BETA_INDEX) {
			// The Beta→Alpha hop crosses Earth exactly once.
			credits += EARTH_GRANT;
		}
	}

	const trapped = finalPosition === BLACK_HOLE_INDEX && warpedTo === null;
	const grant = credits - player.credits;
	const moved: Player = {
		...player,
		position: finalPosition,
		credits,
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
	};

	const path: number[] = [];
	for (let step = 1; step <= total; step += 1) {
		path.push((start + step) % BOARD_SIZE);
	}
	const outcome: RollOutcome = {
		dice: roll,
		from: start,
		path,
		landed: destination,
		warpedTo,
		grant,
		trapped,
		drawn: null,
		cardFrom: null,
		cardTo: null,
		cardTrap: false,
		cardGrant: 0,
	};

	// Activity log record for the move (the HUD message is richer view copy).
	const rollText = `${player.name} rolled ${roll[0]} + ${roll[1]} = ${total}`;
	let text =
		warpedTo !== null
			? `${rollText}: ${spaceAt(destination).name} → warp to ${spaceAt(finalPosition).name}.`
			: `${rollText}, landed on ${spaceAt(finalPosition).name}.`;
	if (grant > 0) text += ` Mission Grant +${grant}₡.`;
	if (trapped) text += ` Caught in the Black Hole!`;

	let next = appendLog(replacePlayer(state, state.currentPlayerIndex, moved), player.id, text);
	next = { ...next, lastRoll: outcome };

	// Card spaces draw inside the roll (M3). The effect may move, trap, or pay
	// credits; drawCard records the settled facts on lastRoll for the view.
	const space = spaceAt(next.players[next.currentPlayerIndex].position);
	if (space.kind === "card" && !next.players[next.currentPlayerIndex].inBlackHole) {
		next = drawCard(next, space.deck, rng);
	}
	return next;
}

/** Settled outcome for a roll that moved nothing (held/auto-paid in the hole). */
function heldRoll(state: GameState, trapped: boolean): RollOutcome {
	const player = activePlayer(state);
	const roll = state.dice as DiceRoll;
	return {
		dice: roll,
		from: player.position,
		path: [],
		landed: player.position,
		warpedTo: null,
		grant: 0,
		trapped,
		drawn: null,
		cardFrom: null,
		cardTo: null,
		cardTrap: false,
		cardGrant: 0,
	};
}

function resolveTrappedTurn(state: GameState, rng: () => number): GameState {
	const trapped = activePlayer(state);
	const roll = state.dice as DiceRoll;

	if (isDoubles(roll)) {
		// Doubles blow the ship out of the Event Horizon; move as a normal turn.
		// Destinations from 14 with a doubles total (2–12) are 16–26, so this
		// can never re-trap on 14. Escape Thrusters are NOT burned here: the
		// escape is free, and the card stays with the player.
		const freed: GameState = replacePlayer(state, state.currentPlayerIndex, {
			...trapped,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
		return resolveNormalTurn(freed, rng);
	}

	const turns = trapped.blackHoleTurns + 1;
	if (turns >= BLACK_HOLE_MAX_TURNS) {
		// Escape Thrusters first: a held card burns for a free release.
		if (hasEscapeThrusters(trapped)) {
			const freed = replacePlayer(state, state.currentPlayerIndex, {
				...trapped,
				inBlackHole: false,
				blackHoleTurns: 0,
			});
			const burned = consumeEscapeThruster(freed);
			const withOutcome = { ...burned, lastRoll: heldRoll(burned, false) };
			return appendLog(
				withOutcome,
				trapped.id,
				`${trapped.name} burned an Escape Thrusters card — free of the Event Horizon!`,
			);
		}
		// Auto-pay on the 3rd trapped turn; the ship stays on the Black Hole.
		if (trapped.credits >= BLACK_HOLE_FUEL_COST) {
			const freed = replacePlayer(state, state.currentPlayerIndex, {
				...trapped,
				credits: trapped.credits - BLACK_HOLE_FUEL_COST,
				inBlackHole: false,
				blackHoleTurns: 0,
			});
			const withOutcome = { ...freed, lastRoll: heldRoll(freed, false) };
			return appendLog(
				withOutcome,
				trapped.id,
				`${trapped.name} auto-paid ${BLACK_HOLE_FUEL_COST}₡ fuel and broke free.`,
			);
		}
		// Short on credits: the fuel becomes a bank debt; the ship stays trapped
		// (counter held) until the debt is settled or bankruptcy is declared.
		const demand: LiquidationDemand = {
			owed: BLACK_HOLE_FUEL_COST,
			creditorId: null,
			source: "fuel",
		};
		return appendLog(
			{ ...state, liquidation: demand, lastRoll: heldRoll(state, true) },
			trapped.id,
			`${trapped.name} can't afford the ${BLACK_HOLE_FUEL_COST}₡ auto-pay fuel — liquidation!`,
		);
	}
	const held = replacePlayer(state, state.currentPlayerIndex, {
		...trapped,
		blackHoleTurns: turns,
	});
	const withOutcome = { ...held, lastRoll: heldRoll(held, true) };
	return appendLog(
		withOutcome,
		trapped.id,
		`${trapped.name} rolled ${roll[0]} + ${roll[1]} — held in the Event Horizon (${turns}/${BLACK_HOLE_MAX_TURNS}).`,
	);
}
