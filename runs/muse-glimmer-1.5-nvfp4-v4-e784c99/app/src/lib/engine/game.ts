import { BOARD, EARTH_INDEX } from "./board";
import { initialDeck, seededRng, shuffle } from "./cards";
import { netWorth } from "./economy";
import { dieFrom, resolveLanding, rollTrapped, validateDice, withPlayer } from "./movement";
import {
	BLACK_HOLE_FUEL_COST,
	type GameState,
	type HullId,
	type Player,
	type PlayerConfig,
	type SpeedModifiers,
	STARTING_CREDITS,
	TURN_LIMIT_ROUNDS,
} from "./types";

export {
	AUCTION_MIN_INCREMENT,
	auctionBid,
	auctionDropOut,
	auctionMinBid,
	auctionQuickBid,
	auctionStartingBid,
	enterAuction,
} from "./auction";
export { acknowledgeCard } from "./cards";
export {
	acceptTakeover,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	declineTakeover,
	declineUpgrade,
	mortgage,
	passProperty,
	sellUpgrade,
} from "./economy-actions";
export { acceptTrade, declineTrade, isValidTradeOffer, proposeTrade } from "./trading";

const FLEET: readonly { hull: HullId; name: string; color: string }[] = [
	{ hull: "vanguard", name: "VANGUARD-1", color: "#4be1ff" },
	{ hull: "cassini", name: "CASSINI-2", color: "#ffb84d" },
	{ hull: "helios", name: "HELIOS-3", color: "#4fe3a5" },
	{ hull: "aegis", name: "AEGIS-4", color: "#c59bff" },
];

export function defaultPlayerConfigs(playerCount: number): PlayerConfig[] {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`Player count must be 2, 3 or 4, got ${playerCount}`);
	}
	return FLEET.slice(0, playerCount).map((f) => ({ name: f.name, hull: f.hull, color: f.color }));
}

export interface CreateGameOptions {
	configs?: PlayerConfig[];
	modifiers?: Partial<SpeedModifiers>;
	rng?: () => number;
}

export function createGame(playerCount: number, opts: CreateGameOptions = {}): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new RangeError(`Player count must be 2, 3 or 4, got ${playerCount}`);
	}
	const configs = opts.configs ?? defaultPlayerConfigs(playerCount);
	if (configs.length !== playerCount) {
		throw new RangeError(`Expected ${playerCount} player configs, got ${configs.length}`);
	}
	const knownHulls = new Set(FLEET.map((f) => f.hull));
	if (new Set(configs.map((c) => c.hull)).size !== configs.length) {
		throw new RangeError("Player hulls must be distinct");
	}
	for (const c of configs) {
		if (!knownHulls.has(c.hull)) throw new RangeError(`Unknown hull: ${String(c.hull)}`);
	}
	const rng = opts.rng ?? seededRng(0x9e3779b9 ^ (playerCount * 2654435761));
	const players: Player[] = configs.map((c, index) => {
		const fallback = FLEET.find((f) => f.hull === c.hull) ?? FLEET[index];
		const controller = c.controller === "ai" ? "ai" : "human";
		return {
			id: `p${index}`,
			index,
			name: c.name.trim() ? c.name : (fallback?.name ?? `PLAYER-${index + 1}`),
			hull: c.hull,
			color: c.color.trim() ? c.color : (fallback?.color ?? "#4be1ff"),
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			hasEscapeThrusters: false,
			controller,
			aiProfile:
				controller === "ai" ? (c.aiProfile === "aggressive" ? "aggressive" : "conservative") : null,
		};
	});
	const modifiers: SpeedModifiers = {
		quickStart: false,
		turnLimit: false,
		hostileTakeover: false,
		...opts.modifiers,
	};
	const state: GameState = {
		players,
		currentPlayerIndex: 0,
		phase: "awaitingRoll",
		lastRoll: null,
		lastMove: null,
		ownership: {},
		pendingAction: null,
		pendingTrade: null,
		winnerId: null,
		lastRent: null,
		modifiers,
		round: 1,
		decks: { anomaly: initialDeck("anomaly", rng), subspace: initialDeck("subspace", rng) },
		lastCardDraw: null,
	};
	if (!modifiers.quickStart) return state;
	// Quick Start: one shuffled deal of property indices, 2 distinct per player, free.
	const propertyIndices = shuffle(
		BOARD.filter((s) => s.kind === "property").map((s) => s.index),
		rng,
	);
	const ownership: GameState["ownership"] = {};
	players.forEach((player, i) => {
		for (const spaceIndex of propertyIndices.slice(i * 2, i * 2 + 2)) {
			ownership[spaceIndex] = { ownerId: player.id, upgradeLevel: 0, mortgaged: false };
		}
	});
	return { ...state, ownership };
}

/**
 * Dice are validated before the phase guard (invalid dice throw even in the
 * wrong phase). Wrong phase with valid dice is a no-op returning `state`.
 * When `dice` is omitted, `rng` must be supplied (engine stays deterministic).
 */
export function rollDiceAndMove(
	state: GameState,
	dice?: readonly [number, number],
	rng?: () => number,
	cardRng?: () => number,
): GameState {
	let roll: readonly [number, number];
	if (dice) {
		roll = dice;
	} else if (rng) {
		roll = [dieFrom(rng), dieFrom(rng)];
	} else {
		throw new RangeError("rollDiceAndMove requires dice or an rng");
	}
	validateDice(roll);
	if (state.phase !== "awaitingRoll" || state.pendingTrade !== null) return state;
	// Card draws default to the dice rng, else a dice-seeded PRNG: deterministic
	// given the dice, so headless tests never need Math.random.
	const cards: () => number =
		cardRng ?? rng ?? seededRng((roll[0] * 7 + roll[1] * 13 + state.currentPlayerIndex * 31) | 0);
	const player = state.players[state.currentPlayerIndex];
	if (!player) return state;
	if (player.inBlackHole) return rollTrapped(state, player, roll, cards);
	return resolveLanding(state, player, roll, roll[0] + roll[1], false, cards);
}

/** No-op unless phase is awaitingEndTurn; skips bankrupt players (bounded). */
export function endTurn(state: GameState): GameState {
	if (
		state.phase !== "awaitingEndTurn" ||
		state.pendingTrade !== null ||
		state.players.length === 0
	)
		return state;
	for (let step = 1; step <= state.players.length; step += 1) {
		const nextIndex = (state.currentPlayerIndex + step) % state.players.length;
		if (!state.players[nextIndex]?.bankrupt) {
			const round = nextIndex < state.currentPlayerIndex ? state.round + 1 : state.round;
			if (state.modifiers.turnLimit && round > TURN_LIMIT_ROUNDS) {
				// Highest net worth wins; strict > keeps the lowest index on ties.
				let winnerId: string | null = null;
				let best = -1;
				for (const player of state.players) {
					if (player.bankrupt) continue;
					const worth = netWorth(state, player.id);
					if (worth > best) {
						best = worth;
						winnerId = player.id;
					}
				}
				return { ...state, currentPlayerIndex: nextIndex, phase: "gameOver", round, winnerId };
			}
			return { ...state, currentPlayerIndex: nextIndex, phase: "awaitingRoll", round };
		}
	}
	return state;
}

/**
 * Manual Black Hole escape: only the current player, only while awaitingRoll
 * (pre-roll), only if affordable. Releases the trap and stays awaitingRoll so
 * the player may roll immediately. Otherwise a no-op.
 */
export function payBlackHoleEscape(
	state: GameState,
	cost: number = BLACK_HOLE_FUEL_COST,
): GameState {
	if (!Number.isInteger(cost) || cost < 0) throw new RangeError(`Invalid fuel cost: ${cost}`);
	if (state.phase !== "awaitingRoll" || state.pendingTrade !== null) return state;
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole || player.credits < cost) return state;
	return withPlayer(state, {
		...player,
		credits: player.credits - cost,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
}
