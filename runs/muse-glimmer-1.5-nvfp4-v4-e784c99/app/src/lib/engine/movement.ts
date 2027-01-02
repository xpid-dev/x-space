import { enterAuction } from "./auction";
import {
	BLACK_HOLE_INDEX,
	EARTH_INDEX,
	spaceAt,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_JUMP,
} from "./board";
import { applyCard, drawCard, saveWithThrusters, seededRng } from "./cards";
import { calculateRent, isPurchasable, nextUpgradeLevel, upgradeCost } from "./economy";
import {
	BLACK_HOLE_FUEL_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	type GameState,
	type LastMove,
	type Player,
} from "./types";
export function validateDice(dice: readonly [number, number]): void {
	for (const die of dice) {
		if (!Number.isInteger(die) || die < 1 || die > 6) {
			throw new RangeError(`Dice values must be integers 1-6, got ${die}`);
		}
	}
}

export function dieFrom(rng: () => number): number {
	return 1 + Math.floor(rng() * 6);
}

export function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}

/** Walk dice steps from `from`; returns visited positions and whether Earth was crossed. */
function walkSteps(from: number, roll: number): { steps: number[]; passedEarth: boolean } {
	const steps: number[] = [];
	for (let i = 1; i <= roll; i += 1) steps.push((from + i) % BOARD_SIZE);
	return { steps, passedEarth: steps.includes(EARTH_INDEX) };
}

/**
 * Black Hole transition table (current player is trapped, phase awaitingRoll):
 * - doubles: escape, clear trap, move normally and resolve the landing.
 * - non-doubles: blackHoleTurns +1 (capped at 3); on reaching 3, auto-pay
 *   BLACK_HOLE_FUEL_COST if affordable (release, no move). If unaffordable the
 *   player stays trapped at turns=3 and auto-pay is retried on each later
 *   failed roll. Either way the turn ends (phase -> awaitingEndTurn).
 * - Manual escape via payBlackHoleEscape is separate and keeps awaitingRoll.
 */
export function rollTrapped(
	state: GameState,
	player: Player,
	dice: readonly [number, number],
	cardRng: () => number,
): GameState {
	const [d1, d2] = dice;
	const roll = d1 + d2;
	if (d1 === d2) {
		const moved = { ...player, inBlackHole: false, blackHoleTurns: 0 };
		return resolveLanding(state, moved, dice, roll, true, cardRng);
	}
	const turns = Math.min(3, player.blackHoleTurns + 1);
	const canAutoPay = turns >= 3 && player.credits >= BLACK_HOLE_FUEL_COST;
	const next: Player = canAutoPay
		? {
				...player,
				credits: player.credits - BLACK_HOLE_FUEL_COST,
				inBlackHole: false,
				blackHoleTurns: 0,
			}
		: { ...player, blackHoleTurns: turns };
	const lastMove: LastMove = {
		playerId: player.id,
		from: player.position,
		steps: [],
		finalPosition: player.position,
		passedEarth: false,
		trapped: next.inBlackHole,
	};
	return {
		...withPlayer(state, next),
		phase: "awaitingEndTurn",
		lastRoll: dice,
		lastMove,
		pendingAction: null,
		lastRent: null,
	};
}

/** Move from `player.position` by `roll` dice steps, then resolve landing effects. */
export function resolveLanding(
	state: GameState,
	player: Player,
	dice: readonly [number, number],
	roll: number,
	escaped = false,
	cardRng: () => number = seededRng(0),
): GameState {
	const from = player.position;
	const { steps, passedEarth: dicePassedEarth } = walkSteps(from, roll);
	let landing = steps[steps.length - 1] ?? player.position;
	let warpedFrom: number | undefined;
	let passedEarth = dicePassedEarth;
	let credits = player.credits + (passedEarth ? EARTH_GRANT : 0);
	// Single warp only: the destination is never re-checked.
	if (landing === WORMHOLE_ALPHA_INDEX) {
		warpedFrom = landing;
		landing = (landing + WORMHOLE_JUMP) % BOARD_SIZE;
	} else if (landing === WORMHOLE_BETA_INDEX) {
		warpedFrom = landing;
		landing = (landing + WORMHOLE_JUMP) % BOARD_SIZE;
		if (!passedEarth) {
			passedEarth = true;
			credits += EARTH_GRANT;
		}
	}
	const trapped = landing === BLACK_HOLE_INDEX;
	const next: Player = {
		...player,
		position: landing,
		credits,
		inBlackHole: trapped,
		blackHoleTurns: trapped ? 0 : player.blackHoleTurns,
	};
	const lastMove: LastMove = {
		playerId: player.id,
		from,
		steps,
		finalPosition: landing,
		passedEarth,
		...(warpedFrom !== undefined ? { warpedFrom } : {}),
		trapped,
		...(escaped ? { escaped: true } : {}),
	};
	const base: GameState = {
		...withPlayer(state, next),
		phase: "awaitingEndTurn",
		lastRoll: dice,
		lastMove,
		pendingAction: null,
		lastRent: null,
	};
	if (trapped) {
		if (next.hasEscapeThrusters) {
			const saved = saveWithThrusters(base, next);
			return {
				...saved.state,
				lastMove: { ...lastMove, finalPosition: 0, trapped: false },
			};
		}
		return base;
	}
	const landedSpace = spaceAt(landing);
	if (landedSpace.kind === "card") {
		const drawn = drawCard(base, landedSpace.deck, cardRng);
		if (!drawn.card) return drawn.state;
		return applyCard(drawn.state, drawn.card);
	}
	return resolveEconomyLanding(base, next, landing);
}

/** Economy resolution for the final (post-warp) landing space. */
function resolveEconomyLanding(state: GameState, player: Player, landing: number): GameState {
	const space = spaceAt(landing);
	if (!isPurchasable(space)) return state;
	const ownership = state.ownership[landing];
	if (!ownership) {
		if (player.credits >= space.price) {
			return {
				...state,
				phase: "awaitingBuy",
				pendingAction: { kind: "buy", spaceIndex: landing },
			};
		}
		// Cannot afford the list price: the unclaimed space goes to auction.
		return enterAuction(state, landing, player.id);
	}
	if (ownership.ownerId === player.id) {
		const nextLevel = nextUpgradeLevel(state, landing);
		if (nextLevel !== null && space.kind === "property" && player.credits >= upgradeCost(landing)) {
			return {
				...state,
				phase: "awaitingUpgrade",
				pendingAction: { kind: "upgrade", spaceIndex: landing },
			};
		}
		return state;
	}
	if (ownership.mortgaged) return state;
	// Hostile Takeover takes precedence over rent when affordable and eligible.
	if (
		state.modifiers.hostileTakeover &&
		space.kind === "property" &&
		ownership.upgradeLevel === 0 &&
		player.credits >= 2 * space.price
	) {
		return {
			...state,
			phase: "awaitingTakeover",
			pendingAction: { kind: "takeover", spaceIndex: landing, ownerId: ownership.ownerId },
		};
	}
	const rent = calculateRent(state, landing);
	if (rent <= 0) return state;
	if (player.credits >= rent) {
		const owner = state.players.find((p) => p.id === ownership.ownerId);
		if (!owner) return state;
		return {
			...state,
			players: state.players.map((p) =>
				p.id === player.id
					? { ...p, credits: p.credits - rent }
					: p.id === owner.id
						? { ...p, credits: p.credits + rent }
						: p,
			),
			lastRent: { payerId: player.id, ownerId: owner.id, amount: rent, spaceIndex: landing },
		};
	}
	return {
		...state,
		phase: "awaitingLiquidation",
		pendingAction: {
			kind: "liquidation",
			spaceIndex: landing,
			amount: rent,
			creditorId: ownership.ownerId,
		},
	};
}
