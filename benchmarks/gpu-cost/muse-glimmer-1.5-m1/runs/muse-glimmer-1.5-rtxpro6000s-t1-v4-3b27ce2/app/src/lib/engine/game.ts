import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	DEFAULT_ROSTER,
	EARTH_GRANT,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
	WORMHOLE_DISTANCE,
} from "./board";
import type { GameState, Player } from "./types";

export function createGame(playerCount: number): GameState {
	if (
		!Number.isInteger(playerCount) ||
		(playerCount !== 2 && playerCount !== 3 && playerCount !== 4)
	) {
		throw new RangeError(`playerCount must be 2, 3, or 4; got ${playerCount}`);
	}
	const players: Player[] = DEFAULT_ROSTER.slice(0, playerCount).map((entry, id) => ({
		id,
		name: entry.name,
		hull: entry.hull,
		color: entry.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		phase: "awaiting-roll",
		log: [`Mission launched · ${playerCount} commanders aboard. ${players[0]?.name} has the helm.`],
	};
}

function rollDie(rng: () => number): number {
	const value = rng();
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value >= 1) {
		throw new RangeError(`rng() must return a number in [0, 1); got ${value}`);
	}
	return Math.floor(value * 6) + 1;
}

function withPlayer(state: GameState, player: Player): GameState {
	return {
		...state,
		players: state.players.map((p) => (p.id === player.id ? player : p)),
	};
}

/** Landing resolution after a dice move: Earth wrap grant, wormholes, Black Hole trap. */
function resolveLanding(player: Player, notes: string[]): Player {
	let { position, credits, inBlackHole, blackHoleTurns } = player;
	if (position === WORMHOLE_ALPHA_INDEX) {
		position = (position + WORMHOLE_DISTANCE) % BOARD_SIZE;
		notes.push(
			`${player.name} warped via Wormhole Alpha → Sector ${String(position).padStart(2, "0")}`,
		);
	} else if (position === WORMHOLE_BETA_INDEX) {
		position = (position + WORMHOLE_DISTANCE) % BOARD_SIZE;
		credits += EARTH_GRANT;
		notes.push(
			`${player.name} warped via Wormhole Beta → Sector ${String(position).padStart(2, "0")} · Earth Flyby: +${EARTH_GRANT} CR Mission Grant credited`,
		);
	}
	if (position === BLACK_HOLE_INDEX) {
		inBlackHole = true;
		blackHoleTurns = 0;
		notes.push(
			`Event Horizon lock — ${player.name} trapped · roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR thruster fuel`,
		);
	}
	return { ...player, position, credits, inBlackHole, blackHoleTurns };
}

function moveAndResolve(player: Player, rollTotal: number, notes: string[]): Player {
	const raw = player.position + rollTotal;
	const wrapped = raw >= BOARD_SIZE;
	let credits = player.credits;
	if (wrapped) {
		credits += EARTH_GRANT;
		notes.push(`Earth Flyby: +${EARTH_GRANT} CR Mission Grant credited`);
	}
	const landed = {
		...player,
		credits,
		position: raw % BOARD_SIZE,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return resolveLanding(landed, notes);
}

export function rollDiceAndMove(state: GameState, rng: () => number): GameState {
	if (state.phase !== "awaiting-roll") {
		throw new Error(`Cannot roll dice while phase is ${state.phase}`);
	}
	const active = state.players[state.currentPlayerIndex];
	if (!active) throw new Error("No active player");
	const d1 = rollDie(rng);
	const d2 = rollDie(rng);
	const total = d1 + d2;
	const isDoubles = d1 === d2;
	const notes: string[] = [
		`${active.name} rolls ${d1} + ${d2} = ${total}${isDoubles ? " · DOUBLES" : ""}`,
	];
	const lastRoll: readonly [number, number] = [d1, d2];

	if (active.inBlackHole) {
		if (isDoubles) {
			notes.push(`${active.name} escapes the Event Horizon on doubles`);
			const moved = moveAndResolve(active, total, notes);
			return {
				...withPlayer(state, moved),
				phase: "awaiting-end-turn",
				lastRoll,
				log: [...state.log, ...notes],
			};
		}
		const turns = active.blackHoleTurns + 1;
		// 3rd (and later) trapped turns auto-pay fuel if affordable, using this roll.
		if (turns >= 3 && active.credits >= BLACK_HOLE_FUEL_COST) {
			notes.push(
				`${active.name} auto-burns ${BLACK_HOLE_FUEL_COST} CR thruster fuel to escape the Event Horizon`,
			);
			const fueled = { ...active, credits: active.credits - BLACK_HOLE_FUEL_COST };
			const moved = moveAndResolve(fueled, total, notes);
			return {
				...withPlayer(state, moved),
				phase: "awaiting-end-turn",
				lastRoll,
				log: [...state.log, ...notes],
			};
		}
		notes.push(
			`${active.name} stays in the Event Horizon (${turns}/3 turns) — roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR fuel`,
		);
		return {
			...withPlayer(state, { ...active, blackHoleTurns: turns }),
			phase: "awaiting-end-turn",
			lastRoll,
			log: [...state.log, ...notes],
		};
	}

	const moved = moveAndResolve(active, total, notes);
	return {
		...withPlayer(state, moved),
		phase: "awaiting-end-turn",
		lastRoll,
		log: [...state.log, ...notes],
	};
}

/** Manual fuel escape: trapped + affordable only. No movement; phase stays awaiting-roll. */
export function payBlackHoleFuel(state: GameState): GameState {
	if (state.phase !== "awaiting-roll") {
		throw new Error(`Cannot pay fuel while phase is ${state.phase}`);
	}
	const active = state.players[state.currentPlayerIndex];
	if (!active) throw new Error("No active player");
	if (!active.inBlackHole) throw new Error(`${active.name} is not trapped in the Black Hole`);
	if (active.credits < BLACK_HOLE_FUEL_COST) {
		throw new Error(`${active.name} cannot afford ${BLACK_HOLE_FUEL_COST} CR thruster fuel`);
	}
	const player: Player = {
		...active,
		credits: active.credits - BLACK_HOLE_FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return {
		...withPlayer(state, player),
		log: [
			...state.log,
			`${active.name} burns ${BLACK_HOLE_FUEL_COST} CR thruster fuel to escape the Event Horizon`,
		],
	};
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end-turn") {
		throw new Error(`Cannot end turn while phase is ${state.phase}`);
	}
	const next = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: next,
		phase: "awaiting-roll",
		log: [...state.log, `Helm handover → ${state.players[next]?.name}`],
	};
}
