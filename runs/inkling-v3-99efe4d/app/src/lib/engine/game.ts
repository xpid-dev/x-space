import {
	BLACK_HOLE_INDEX,
	BOARD_INDEX_MAP,
	EARTH_CREDITS,
	EARTH_INDEX,
	PROPERTY_INDICES,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import { createCardsState, drawCard, shuffleIndices } from "./cards";
import { netWorth } from "./economy";
import { MAX_LOG_ENTRIES } from "./log";
import { simulateTravel } from "./movement";
import { isBlocked } from "./pending";
import { type Rng, randomRng } from "./rng";
import { nextActiveIndex, resolveWinner } from "./turn-order";
import type {
	DiceState,
	GameState,
	Modifiers,
	MoveRecord,
	PlayerCount,
	PlayerState,
} from "./types";

export const STARTING_CREDITS = 1000;
export { EARTH_CREDITS };
export const FUEL_COST = 150;
/** On the 3rd trapped roll (blackHoleTurns >= 2), an affordable player is auto-relieved of the Black Hole (if affordable). */
export const AUTO_PAUSE_TURN = 2;
/** Turn Limit modifier: end the match when the round exceeds this. */
export const TURN_LIMIT_ROUNDS = 20;
/** Deterministic, pure game state transitions. No DOM, no Svelte, no Math.random. */

function clonePlayers(players: PlayerState[]): PlayerState[] {
	return players.map((p) => ({ ...p }));
}

function defaultPlayer(id: number, credits: number, name?: string): PlayerState {
	const trimmed = name?.trim().replace(/\s+/g, " ").slice(0, 24) || "";
	return {
		id,
		name: trimmed || `Player ${id + 1}`,
		position: EARTH_INDEX,
		credits,
		inBlackHole: false,
		blackHoleTurns: 0,
		bankrupt: false,
		escapeThrusters: 0,
	};
}

/** Deterministic game creation. `opts` lets a test seam set per-player credits, names and modifiers. */
export function createGame(
	playerCount: PlayerCount,
	opts?: { credits?: number[]; names?: string[]; modifiers?: Partial<Modifiers> },
): GameState {
	if (playerCount < 2 || playerCount > 4) {
		throw new RangeError("Space Monopoly supports 2–4 players");
	}
	if (opts?.credits) {
		if (opts.credits.length !== playerCount) {
			throw new RangeError("credits array must match the player count");
		}
		for (const c of opts.credits) {
			if (!Number.isInteger(c) || c < 0) {
				throw new RangeError("credits must be whole numbers ≥ 0");
			}
		}
	}
	if (opts?.names && opts.names.length !== playerCount) {
		throw new RangeError("names array must match the player count");
	}
	const modifiers: Modifiers = {
		quickStart: opts?.modifiers?.quickStart ?? false,
		turnLimit: opts?.modifiers?.turnLimit ?? false,
		hostileTakeover: opts?.modifiers?.hostileTakeover ?? false,
	};
	return {
		version: 4,
		players: Array.from({ length: playerCount }, (_, i) =>
			defaultPlayer(i, opts?.credits?.[i] ?? STARTING_CREDITS, opts?.names?.[i]),
		),
		currentPlayerIndex: 0,
		dice: null,
		lastMove: null,
		ownership: {},
		winnerIndex: null,
		log: [{ id: 1, text: `Match started — ${playerCount} players on the board` }],
		logSeq: 2,
		cards: createCardsState(),
		round: 1,
		modifiers,
		lastCard: null,
		pendingAuction: null,
		pendingTrade: null,
	};
}

/**
 * Quick Start modifier: deal 2 random unowned properties to each player.
 * Properties are drawn from a Fisher–Yates shuffle of the 16 property
 * indices — the shuffle is single-pass, deterministic for a given rng, and
 * distinct across players in table order. No rent: dealt at game start.
 */
export function dealQuickStart(state: GameState, rng: Rng): GameState {
	if (isBlocked(state)) return state;
	if (state.winnerIndex !== null) return state;
	const shuffled = shuffleIndices(PROPERTY_INDICES, rng);
	const ownership = { ...state.ownership };
	let log = [...state.log];
	let logSeq = state.logSeq;
	let starPlayer = 0;
	for (const player of state.players) {
		const dealt: number[] = [];
		for (let i = 0; i < 2; i++) {
			const idx = shuffled[starPlayer];
			starPlayer++;
			if (idx === undefined) break;
			if (ownership[idx]) continue; // already owned — skip defensively (never at game start)
			const space = BOARD_INDEX_MAP.get(idx);
			if (!space) continue;
			dealt.push(idx);
			ownership[idx] = { ownerId: player.id, outposts: 0, starbase: false };
		}
		if (dealt.length === 0) continue;
		const names = dealt.map((i) => BOARD_INDEX_MAP.get(i)?.name ?? `space ${i}`).join(", ");
		log.push({ id: logSeq, text: `Quick Start: ${player.name} → ${names}` });
		logSeq++;
	}
	log = log.slice(-MAX_LOG_ENTRIES);
	return { ...state, ownership, log, logSeq };
}

function drawD6(rng: Rng): number {
	return Math.floor(rng() * 6) + 1;
}

function forgedState(
	state: GameState,
	nextPlayers: PlayerState[],
	lastMove: MoveRecord | null,
	logEntry: string,
	dice: DiceState | null,
): GameState {
	const base =
		state.log.length >= MAX_LOG_ENTRIES ? state.log.slice(-(MAX_LOG_ENTRIES - 1)) : [...state.log];
	base.push({ id: state.logSeq, text: logEntry });
	return {
		...state,
		players: nextPlayers,
		dice,
		lastMove,
		// A fresh move never carries a pending card — the card phase re-sets
		// lastCard on demand (see applyCardDraw).
		lastCard: null,
		log: base,
		logSeq: state.logSeq + 1,
	};
}

/**
 * Card draw hook — the single place card draws happen on a move.
 *
 * Only a real landing move triggers a draw: warps and black-hole traps never
 * land on card spaces anyway, and a fuel escape never moves. When the final
 * position is a card space and a cardRng seam is supplied, draw the card and
 * apply its effect in the same transition.
 *
 * `cardRng` may be undefined (older callers, no seam): then no card is
 * drawn and the previous contract holds.
 */
function applyCardDraw(state: GameState, cardRng?: Rng): GameState {
	if (!cardRng) return state;
	const move = state.lastMove;
	if (!move || move.trapped || move.warped) return state;
	const space = BOARD_INDEX_MAP.get(move.to);
	if (space?.type !== "card") return state;
	const result = drawCard(state, space.index, cardRng);
	return result.state;
}

/**
 * Roll 2d6 and move the active player. Pure: returns a new GameState.
 *
 * The optional `cardRng` is the sanctioned card sub-stream (see rng.ts):
 * when supplied, a landing on a card space draws the matching deck and
 * applies its effect atomically — the roll's dice stream is never touched.
 */
export function rollDiceAndMove(
	state: GameState,
	rng: Rng = randomRng(),
	cardRng?: Rng,
): GameState {
	if (isBlocked(state)) return state;
	if (state.winnerIndex !== null) return state;
	const activeIdx = state.currentPlayerIndex;
	const activePlayer = state.players[activeIdx];
	if (!activePlayer || activePlayer.bankrupt) return state;
	const first = drawD6(rng);
	const second = drawD6(rng);
	const roll = first + second;
	const dice: [number, number] = [first, second];

	const nextPlayers = clonePlayers(state.players);
	const player = nextPlayers[activeIdx];

	if (player.inBlackHole) {
		return applyCardDraw(
			rollTrapped(state, nextPlayers, activeIdx, first, second, roll, dice),
			cardRng,
		);
	}

	const startPos = player.position;
	const travel = simulateTravel(startPos, roll);
	const trapped = !travel.warped && travel.pos === BLACK_HOLE_INDEX;

	player.position = travel.pos;
	player.credits += travel.earthCredits;
	player.inBlackHole = trapped;
	player.blackHoleTurns = 0;

	const lastMove: MoveRecord = {
		player: activeIdx,
		from: startPos,
		to: travel.pos,
		path: travel.path,
		earthCredits: travel.earthCredits,
		roll,
		dice,
		landedOn: travel.landedOn,
		warped: travel.warped,
		trapped,
	};

	const destName = trapped
		? "the Black Hole"
		: travel.warped
			? `Wormhole ${travel.pos === WORMHOLE_BETA_INDEX ? "Beta" : "Alpha"}`
			: (BOARD_INDEX_MAP.get(travel.pos)?.name ?? `space ${travel.pos}`);
	const earthNote = travel.earthCredits > 0 ? ` (+${travel.earthCredits} Mission Grant)` : "";
	const logEntry = trapped
		? `${player.name} rolled ${roll} — trapped in the Black Hole!`
		: travel.warped
			? `${player.name} rolled ${roll} — warped through Wormhole ${travel.landedOn === WORMHOLE_ALPHA_INDEX ? "Alpha" : "Beta"} → ${destName}${earthNote}`
			: `${player.name} rolled ${roll} → landed on ${destName}${earthNote}`;

	return applyCardDraw(
		forgedState(state, nextPlayers, lastMove, logEntry, { first, second, total: roll }),
		cardRng,
	);
}

/** Trapped roll: doubles escape (+ move), 3rd trapped turn auto-pay, else stay. */
function rollTrapped(
	state: GameState,
	nextPlayers: PlayerState[],
	activeIdx: number,
	first: number,
	second: number,
	roll: number,
	dice: [number, number],
): GameState {
	const player = nextPlayers[activeIdx];
	const startPos = player.position;

	if (first === second) {
		// Doubles escape: freed, then move normally from the Black Hole.
		const travel = simulateTravel(startPos, roll);
		player.position = travel.pos;
		player.credits += travel.earthCredits;
		player.inBlackHole = false;
		player.blackHoleTurns = 0;

		const lastMove: MoveRecord = {
			player: activeIdx,
			from: startPos,
			to: travel.pos,
			path: travel.path,
			earthCredits: travel.earthCredits,
			roll,
			dice,
			landedOn: travel.landedOn,
			warped: travel.warped,
			trapped: false,
		};
		const earthNote = travel.earthCredits > 0 ? ` (+${travel.earthCredits} Mission Grant)` : "";
		const logEntry = `${player.name} rolled doubles (${roll}) — escaped the Black Hole → ${BOARD_INDEX_MAP.get(travel.pos)?.name ?? `space ${travel.pos}`}${earthNote}`;
		return forgedState(state, nextPlayers, lastMove, logEntry, { first, second, total: roll });
	}

	// Non-doubles while trapped.
	if (player.blackHoleTurns >= AUTO_PAUSE_TURN) {
		// 3rd trapped turn: auto-pay fuel if affordable.
		if (player.credits >= FUEL_COST) {
			player.credits -= FUEL_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			const lastMove: MoveRecord = {
				player: activeIdx,
				from: startPos,
				to: startPos,
				path: [startPos],
				earthCredits: 0,
				roll,
				dice,
				landedOn: startPos,
				warped: false,
				trapped: false,
			};
			return forgedState(
				state,
				nextPlayers,
				lastMove,
				`${player.name} auto-paid ${FUEL_COST} fuel — freed from the Black Hole`,
				{ first, second, total: roll },
			);
		}
		// Unaffordable: stay trapped, counter keeps climbing.
		player.blackHoleTurns += 1;
		const lastMove: MoveRecord = {
			player: activeIdx,
			from: startPos,
			to: startPos,
			path: [startPos],
			earthCredits: 0,
			roll,
			dice,
			landedOn: startPos,
			warped: false,
			trapped: true,
		};
		return forgedState(
			state,
			nextPlayers,
			lastMove,
			`${player.name} rolled ${roll} — couldn't afford fuel, stays trapped (turn ${player.blackHoleTurns})`,
			{ first, second, total: roll },
		);
	}

	// Stay trapped — survivor counter grows.
	player.blackHoleTurns += 1;
	const lastMove: MoveRecord = {
		player: activeIdx,
		from: startPos,
		to: startPos,
		path: [startPos],
		earthCredits: 0,
		roll,
		dice,
		landedOn: startPos,
		warped: false,
		trapped: true,
	};
	return forgedState(
		state,
		nextPlayers,
		lastMove,
		`${player.name} rolled ${roll} — couldn't escape the Black Hole (turn ${player.blackHoleTurns})`,
		{ first, second, total: roll },
	);
}

/** Explicit fuel escape: the active player pays to leave the Black Hole (no move). */
export function payBlackHoleFuel(state: GameState, opts?: { fuelCost?: number }): GameState {
	if (isBlocked(state)) return state;
	const fuelCost = opts?.fuelCost ?? FUEL_COST;
	if (state.winnerIndex !== null) return state;
	const activeIdx = state.currentPlayerIndex;
	const player = state.players[activeIdx];
	if (!player || player.bankrupt || !player.inBlackHole) return state;
	if (player.credits < fuelCost) return state;

	const nextPlayers = clonePlayers(state.players);
	const updated = nextPlayers[activeIdx];
	updated.credits -= fuelCost;
	updated.inBlackHole = false;
	updated.blackHoleTurns = 0;

	const lastMove: MoveRecord = {
		player: activeIdx,
		from: updated.position,
		to: updated.position,
		path: [updated.position],
		earthCredits: 0,
		roll: 0,
		dice: null,
		landedOn: updated.position,
		warped: false,
		trapped: false,
	};

	return forgedState(
		state,
		nextPlayers,
		lastMove,
		`${updated.name} paid ${fuelCost} fuel — freed from the Black Hole`,
		null,
	);
}

/**
 * Advance the turn to the next non-bankrupt player, wrapping around the table.
 * Terminal once a winner is set; bankrupt players are skipped (they never
 * owe, never earn). Winner detection (1 active player) is applied canonically.
 */
export function endTurn(state: GameState): GameState {
	if (isBlocked(state)) return state;
	if (state.winnerIndex !== null) return state;
	const activeIdx = state.currentPlayerIndex;
	if (state.players[activeIdx]?.bankrupt) return state;
	const nextIndex = nextActiveIndex(state, activeIdx);
	let next = { ...state, currentPlayerIndex: nextIndex };
	// A table wrap (last active player → first) starts a new round.
	if (nextIndex < activeIdx) {
		next = { ...next, round: state.round + 1 };
	}
	// Bankruptcy winner takes precedence over the Turn Limit — if the table
	// collapsed this endTurn, that winner holds.
	next = resolveWinner(next);
	if (next.winnerIndex === null && next.modifiers.turnLimit && next.round > TURN_LIMIT_ROUNDS) {
		const active = next.players.filter((p) => !p.bankrupt);
		let bestId: number | null = null;
		let bestWorth = -1;
		for (const player of active) {
			const worth = netWorth(next, player.id);
			// Iteration order breaks ties toward the lowest player index.
			if (worth > bestWorth) {
				bestWorth = worth;
				bestId = player.id;
			}
		}
		if (bestId !== null && bestWorth >= 0) {
			const winner = next.players[bestId];
			const base =
				next.log.length >= MAX_LOG_ENTRIES ? next.log.slice(-(MAX_LOG_ENTRIES - 1)) : [...next.log];
			base.push({
				id: next.logSeq,
				text: `Turn limit reached — ${winner.name} wins on net worth (${bestWorth} CR)`,
			});
			next = {
				...next,
				winnerIndex: bestId,
				log: base,
				logSeq: next.logSeq + 1,
			};
		}
	}
	return next;
}
