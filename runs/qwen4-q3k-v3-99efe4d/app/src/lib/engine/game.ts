import { getSpace } from "./board";
import { CARDS, createDecks, shuffle } from "./cards";
import { netWorth, propertyIndices, upgradeTierCount } from "./economy";
import type { GameEvent, TransitionResult } from "./events";
import {
	BLACK_HOLE_INDEX,
	BLACK_HOLE_MAX_TURNS,
	BOARD_SIZE,
	type CardId,
	DEFAULT_SHIPS,
	EARTH_GRANT,
	EARTH_INDEX,
	FUEL_COST,
	type GameState,
	type Modifiers,
	type Player,
	type PlayerCount,
	type PropertyRecord,
	type Rng,
	type ShipConfig,
	type Space,
	STARTING_CREDITS,
	TURN_LIMIT_ROUNDS,
} from "./types";

/**
 * Pure, synchronous movement engine. Every transition returns a new state;
 * the only nondeterminism is the injected `rng` (default `Math.random`).
 * No DOM, no timers, no clocks.
 */

/** The player whose turn it is. */
export function currentPlayer(state: GameState): Player {
	return state.players[state.currentPlayerIndex] as Player;
}

/** True when both die faces match — the Black Hole escape condition. */
export function isDoubles(dice: readonly [number, number] | null): boolean {
	return dice !== null && dice[0] === dice[1];
}

/** Options for building a match: crew identity, modifiers, and deal rng. */
export interface CreateGameOptions {
	/** Custom player names (empty/missing entries fall back to "Player N"). */
	readonly names?: readonly string[];
	/** Ship identities per player (missing entries fall back to DEFAULT_SHIPS). */
	readonly ships?: readonly ShipConfig[];
	/** Fast-Pace Modifiers — all default to off. */
	readonly modifiers?: Partial<Modifiers>;
	/**
	 * Dedicated rng stream for card decks and Quick Start deals. Never shared
	 * with the dice seam, so forcing dice in tests cannot perturb cards.
	 */
	readonly dealRng?: Rng;
}

/**
 * Initializes a 2–4 player match: every ship docks at Earth with starting
 * credits. With Quick Start, two random unowned properties are dealt to each
 * player from a single shuffled pass over the board's property indices.
 */
export function createGame(playerCount: PlayerCount, opts: CreateGameOptions = {}): GameState {
	const modifiers: Modifiers = {
		quickStart: opts.modifiers?.quickStart ?? false,
		turnLimit: opts.modifiers?.turnLimit ?? false,
		hostileTakeover: opts.modifiers?.hostileTakeover ?? false,
	};
	const dealRng = opts.dealRng ?? Math.random;
	const players: Player[] = [];
	for (let i = 0; i < playerCount; i++) {
		const name = opts.names?.[i]?.trim();
		players.push({
			id: i,
			name: name !== undefined && name.length > 0 ? name : `Player ${i + 1}`,
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			ship: opts.ships?.[i] ?? DEFAULT_SHIPS[i] ?? (DEFAULT_SHIPS[0] as ShipConfig),
			keptCards: [],
		});
	}
	let state: GameState = {
		players,
		currentPlayerIndex: 0,
		dice: null,
		ownership: {},
		phase: "playing",
		winnerId: null,
		victoryBy: null,
		debt: null,
		modifiers,
		round: 1,
		decks: createDecks(dealRng),
		// Milestone 7: no auction or trade pending at launch.
		auction: null,
		pendingTrade: null,
	};
	if (modifiers.quickStart) {
		state = dealQuickStart(state, dealRng);
	}
	return state;
}

/**
 * Quick Start: one shuffled pass over every property index deals exactly two
 * unowned, unbuilt, unmortgaged planets to each player in turn order. The
 * shuffled pool guarantees no property is dealt twice.
 */
function dealQuickStart(state: GameState, rng: Rng): GameState {
	const pool = shuffle(propertyIndices(), rng);
	const ownership: Record<number, PropertyRecord> = { ...state.ownership };
	let cursor = 0;
	for (const player of state.players) {
		for (let k = 0; k < 2 && cursor < pool.length; k++) {
			const index = pool[cursor] as number;
			ownership[index] = { ownerId: player.id, upgrades: 0, mortgaged: false };
			cursor += 1;
		}
	}
	return { ...state, ownership };
}

/** Replaces one player in the roster immutably. */
function withPlayer(state: GameState, player: Player): GameState {
	const players = state.players.slice();
	players[state.currentPlayerIndex] = player;
	return { ...state, players };
}

/**
 * Applies clockwise movement of `steps` spaces (negative steps move backward)
 * and resolves the landing space:
 *  - passing or landing on Earth awards the Mission Grant exactly once;
 *  - Wormhole Alpha (7) warps to 21 with no grant (the hop never crosses Earth);
 *  - Wormhole Beta (21) warps to 7, passing Earth and awarding the grant once;
 *  - the Black Hole (14) traps the ship — unless an Escape Thruster is kept,
 *    which is consumed and lets the ship sail past the Event Horizon;
 *  - warp results are never re-checked, so warps cannot chain.
 *
 * Returns the moved ship plus whether a thruster fired (for event logging).
 */
export function moveShip(player: Player, steps: number): { player: Player; thrusterUsed: boolean } {
	const raw = player.position + steps;
	const landed = ((raw % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	let credits = player.credits + (raw >= BOARD_SIZE ? EARTH_GRANT : 0);
	let position = landed;
	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;

	const space: Space = getSpace(landed);
	if (space.kind === "corner") {
		switch (space.corner) {
			case "wormhole-alpha":
				position = 21; // forward 14; no Earth crossing
				break;
			case "wormhole-beta":
				position = 7; // forward 14, passing Earth
				credits += EARTH_GRANT;
				break;
			case "black-hole":
				if (player.keptCards.length > 0) {
					// Escape Thrusters burn automatically: no trap, card consumed.
					return {
						player: {
							...player,
							position,
							credits,
							keptCards: player.keptCards.slice(1),
						},
						thrusterUsed: true,
					};
				}
				inBlackHole = true;
				blackHoleTurns = 0;
				break;
			case "earth":
				// Grant already awarded by the pass/land rule above.
				break;
		}
	}

	return {
		player: { ...player, position, credits, inBlackHole, blackHoleTurns },
		thrusterUsed: false,
	};
}

/** Rolls 2d6 and resolves the active player's turn. Pure and synchronous. */
export function rollDiceAndMove(state: GameState, rng: Rng = Math.random): GameState {
	const d1 = 1 + Math.floor(rng() * 6);
	const d2 = 1 + Math.floor(rng() * 6);
	const rolled: GameState = { ...state, dice: [d1, d2] };
	const player = currentPlayer(rolled);
	const sum = d1 + d2;

	if (player.inBlackHole) {
		if (!isDoubles([d1, d2])) {
			const turns = player.blackHoleTurns + 1;
			if (turns < BLACK_HOLE_MAX_TURNS) {
				// Wait inside the Event Horizon; the ship does not move.
				return withPlayer(rolled, { ...player, blackHoleTurns: turns });
			}
			// Trapped turn 3: auto-pay fuel, escape, and move by the roll.
			// Milestone 2: when credits cannot cover the fuel, the cost becomes a
			// debt owed to the bank and the ship stays trapped until the debt is
			// settled (which frees it) or the player declares bankruptcy.
			if (player.credits < FUEL_COST) {
				return { ...rolled, debt: { amount: FUEL_COST, creditorId: null } };
			}
			const freed: Player = {
				...player,
				inBlackHole: false,
				blackHoleTurns: 0,
				credits: player.credits - FUEL_COST,
			};
			return withPlayer(rolled, moveShip(freed, sum).player);
		}
		// Doubles: escape and move by the roll; landing effects apply as normal.
		return withPlayer(
			rolled,
			moveShip({ ...player, inBlackHole: false, blackHoleTurns: 0 }, sum).player,
		);
	}

	return withPlayer(rolled, moveShip(player, sum).player);
}

/**
 * Manual fuel escape: pay FUEL_COST and free the ship without moving. The
 * player may still roll this turn (a free move follows). No-op when the ship
 * is free or credits are insufficient — the UI disables the button in that case.
 */
export function payFuel(state: GameState): GameState {
	const player = currentPlayer(state);
	if (!player.inBlackHole || player.credits < FUEL_COST || state.debt !== null) return state;
	return withPlayer(state, {
		...player,
		inBlackHole: false,
		blackHoleTurns: 0,
		credits: player.credits - FUEL_COST,
	});
}

/**
 * Advances the turn to the next solvent player and clears the dice display.
 * Bankrupt players are skipped; a finished match cannot advance further.
 * When the turn order wraps (the next index is lower than the current one),
 * the round increments — and under the Turn Limit modifier, completing round
 * {TURN_LIMIT_ROUNDS} ends the match: the highest net worth wins, ties go to
 * the lowest player id.
 */
export function endTurn(state: GameState): TransitionResult {
	if (state.phase === "victory") return { state, events: [] };
	const count = state.players.length;
	let next = state.currentPlayerIndex;
	for (let step = 1; step <= count; step++) {
		const candidate = (state.currentPlayerIndex + step) % count;
		const player = state.players[candidate];
		if (player && !player.bankrupt) {
			next = candidate;
			break;
		}
	}
	const wrapped = next < state.currentPlayerIndex;
	const round = wrapped ? state.round + 1 : state.round;

	if (wrapped && state.modifiers.turnLimit && state.round >= TURN_LIMIT_ROUNDS) {
		// Match settled: scan players in id order with strict improvement, so
		// ties resolve to the lowest player id.
		let winnerId = 0;
		let best = -1;
		for (const p of state.players) {
			const worth = netWorth(state.ownership, p.id, p.credits);
			if (worth > best) {
				best = worth;
				winnerId = p.id;
			}
		}
		return {
			state: {
				...state,
				currentPlayerIndex: next,
				dice: null,
				round,
				phase: "victory",
				winnerId,
				victoryBy: "round-limit",
			},
			events: [
				{ kind: "round-limit", round: state.round },
				{ kind: "victory", winnerId },
			],
		};
	}

	return { state: { ...state, currentPlayerIndex: next, dice: null, round }, events: [] };
}

/**
 * Applies a drawn card's effect to the active player. Movement resolves
 * through `moveShip` (Earth grant, warps, thruster exit); unpaid bills become
 * a bank debt; tithes are collected only from solvent opponents. Pure and
 * synchronous — the store re-derives landing prompts (rent/buy/upgrade) after
 * the effect settles.
 */
export function applyCardEffect(state: GameState, cardId: CardId): TransitionResult {
	const def = CARDS[cardId];
	if (!def || state.phase !== "playing") return { state, events: [] };
	const player = currentPlayer(state);
	const events: GameEvent[] = [];
	let next = state;
	let amount = 0;
	let thrusterUsed = false;

	/** Pays `cost` from credits; any shortfall becomes a bank debt. */
	const pay = (cost: number): GameState => {
		const paid = Math.min(player.credits, cost);
		const players = state.players.map((p) =>
			p.id === player.id ? { ...p, credits: p.credits - paid } : p,
		);
		let settled: GameState = { ...state, players };
		if (cost - paid > 0) {
			settled = { ...settled, debt: { amount: cost - paid, creditorId: null } };
		}
		return settled;
	};

	switch (def.effect.kind) {
		case "none":
			break;
		case "credit": {
			if (def.effect.amount >= 0) {
				next = withCredits(state, player.id, def.effect.amount);
				amount = def.effect.amount;
			} else {
				const cost = -def.effect.amount;
				next = pay(cost);
				amount = -Math.min(player.credits, cost);
			}
			break;
		}
		case "move-to": {
			const steps = (def.effect.index - player.position + BOARD_SIZE) % BOARD_SIZE;
			const moved = moveShip(player, steps);
			thrusterUsed = moved.thrusterUsed;
			next = withPlayerById(state, moved.player);
			break;
		}
		case "move-by": {
			const moved = moveShip(player, def.effect.steps);
			thrusterUsed = moved.thrusterUsed;
			next = withPlayerById(state, moved.player);
			break;
		}
		case "pay-per-tier": {
			let tiers = 0;
			for (const [, record] of Object.entries(state.ownership)) {
				if (record.ownerId === player.id) tiers += upgradeTierCount(record.upgrades);
			}
			const cost = tiers * def.effect.amount;
			next = pay(cost);
			amount = -Math.min(player.credits, cost);
			break;
		}
		case "tithe": {
			// Solvent opponents pay `amount` each; bankrupt ships pay nothing.
			const perShip = def.effect.amount;
			let collected = 0;
			const players = state.players.map((p) => {
				if (p.id === player.id || p.bankrupt) return p;
				const share = Math.min(p.credits, perShip);
				collected += share;
				return { ...p, credits: p.credits - share };
			});
			next = {
				...state,
				players: players.map((p) =>
					p.id === player.id ? { ...p, credits: p.credits + collected } : p,
				),
			};
			amount = collected;
			break;
		}
		case "keep":
			// Escape Thrusters are kept at draw time; nothing to apply.
			break;
	}

	events.push({ kind: "card-effect", playerId: player.id, cardId, amount });
	if (thrusterUsed) {
		events.push({ kind: "thruster-used", playerId: player.id, spaceIndex: BLACK_HOLE_INDEX });
	}
	return { state: next, events };
}

/** Credits delta applied to one player (positive = gain). */
function withCredits(state: GameState, playerId: number, delta: number): GameState {
	return {
		...state,
		players: state.players.map((p) =>
			p.id === playerId ? { ...p, credits: p.credits + delta } : p,
		),
	};
}

/** Replaces the active player immutably (card effects always hit the drawer). */
function withPlayerById(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}
