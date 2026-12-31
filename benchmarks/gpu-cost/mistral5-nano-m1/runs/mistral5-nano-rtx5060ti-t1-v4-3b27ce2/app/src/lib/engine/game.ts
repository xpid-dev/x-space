import {
	BLACK_HOLE_ESCAPE_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	STARTING_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type {
	DiceRoll,
	EscapeDetails,
	GameState,
	MovementEvent,
	MovementLeg,
	MovementStep,
	Player,
	PlayerCount,
	Rng,
	RollResult,
	TurnState,
} from "./types";

const FLEET = [
	{ callsign: "VANGUARD-1", hull: "vanguard", livery: "#4be1ff" },
	{ callsign: "CASSINI-2", hull: "cassini", livery: "#ffb84d" },
	{ callsign: "HELIOS-3", hull: "helios", livery: "#4fe3a5" },
	{ callsign: "AEGIS-4", hull: "aegis", livery: "#c59bff" },
] as const;

export function createGame(playerCount: PlayerCount): GameState {
	const count: number = playerCount;
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new RangeError("A mission requires 2, 3, or 4 players.");
	}
	return {
		players: FLEET.slice(0, count).map((ship, id) => ({
			id,
			callsign: ship.callsign,
			hull: ship.hull,
			livery: ship.livery,
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		round: 1,
		turn: { phase: "awaiting-roll" },
	};
}

function rollDie(rng: Rng): number {
	const value = rng();
	if (!Number.isFinite(value) || value < 0 || value >= 1) {
		throw new RangeError("Dice RNG must return a finite value in [0, 1).");
	}
	return Math.floor(value * 6) + 1;
}

function makeDice(first: number, second: number): DiceRoll {
	return { first, second, total: first + second, doubles: first === second };
}

function makePath(start: number, distance: number, leg: MovementLeg): MovementStep[] {
	return Array.from({ length: distance }, (_, offset) => {
		const index = (start + offset + 1) % BOARD_SIZE;
		return { index, leg, earthGrant: index === EARTH_INDEX };
	});
}

function withPlayer(state: GameState, player: Player, turn: TurnState): GameState {
	return {
		...state,
		players: state.players.map((candidate) => (candidate.id === player.id ? player : candidate)),
		turn,
	};
}

interface MovementOutcome {
	player: Player;
	path: MovementStep[];
	events: MovementEvent[];
}

function warpDestination(position: number): 7 | 21 | null {
	if (position === WORMHOLE_ALPHA_INDEX) return WORMHOLE_BETA_INDEX;
	if (position === WORMHOLE_BETA_INDEX) return WORMHOLE_ALPHA_INDEX;
	return null;
}

/**
 * Resolves one movement leg and, at most once, a wormhole leg. Earth grants are
 * based on traversed steps, never inferred from the destination alone.
 */
function resolveMovement(
	player: Player,
	dice: DiceRoll,
	leg: MovementLeg,
	escapeDetails?: EscapeDetails,
): MovementOutcome {
	let position = player.position;
	let credits = player.credits;
	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;
	const path: MovementStep[] = [];
	const events: MovementEvent[] = [];

	if (escapeDetails) {
		events.push({ type: "escape", method: escapeDetails.method, cost: escapeDetails.cost });
	}

	const rollPath = makePath(position, dice.total, leg);
	for (const step of rollPath) {
		path.push(step);
		if (step.earthGrant) {
			credits += EARTH_GRANT;
			events.push({ type: "earth", index: EARTH_INDEX, amount: EARTH_GRANT });
		}
	}
	position = rollPath[rollPath.length - 1]?.index ?? position;

	if (position === BLACK_HOLE_INDEX) {
		inBlackHole = true;
		blackHoleTurns = 0;
		events.push({ type: "black-hole", index: BLACK_HOLE_INDEX });
	} else {
		const to = warpDestination(position);
		if (to !== null) {
			const from: 7 | 21 = position === WORMHOLE_ALPHA_INDEX ? 7 : 21;
			events.push({ type: "warp", from, to });
			const warpPath = makePath(position, 14, "warp");
			for (const step of warpPath) {
				path.push(step);
				if (step.earthGrant) {
					credits += EARTH_GRANT;
					events.push({ type: "earth", index: EARTH_INDEX, amount: EARTH_GRANT });
				}
			}
			position = warpPath[warpPath.length - 1]?.index ?? position;
		}
	}

	return {
		player: { ...player, position, credits, inBlackHole, blackHoleTurns },
		path,
		events,
	};
}

function completedResult(
	state: GameState,
	dice: DiceRoll,
	outcome: MovementOutcome,
	from: number,
	escapeDetails?: EscapeDetails,
): RollResult {
	const nextState = withPlayer(state, outcome.player, { phase: "awaiting-end", roll: dice });
	return {
		state: nextState,
		dice,
		path: outcome.path,
		events: outcome.events,
		from,
		to: outcome.player.position,
		...(escapeDetails ? { escape: escapeDetails } : {}),
	};
}

function trappedRoll(state: GameState, player: Player, dice: DiceRoll): RollResult {
	if (dice.doubles) {
		const released = { ...player, inBlackHole: false, blackHoleTurns: 0 };
		const outcome = resolveMovement(released, dice, "escape", { method: "doubles", cost: 0 });
		return completedResult(state, dice, outcome, player.position, {
			method: "doubles",
			cost: 0,
		});
	}

	const turns = player.blackHoleTurns + 1;
	const trapped = { ...player, blackHoleTurns: turns };
	if (turns >= 3 && player.credits >= BLACK_HOLE_ESCAPE_COST) {
		const paid = {
			...trapped,
			credits: player.credits - BLACK_HOLE_ESCAPE_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
		const outcome = resolveMovement(paid, dice, "escape", {
			method: "auto",
			cost: BLACK_HOLE_ESCAPE_COST,
		});
		return completedResult(state, dice, outcome, player.position, {
			method: "auto",
			cost: BLACK_HOLE_ESCAPE_COST,
		});
	}

	const autoPayFailed = turns >= 3 && player.credits < BLACK_HOLE_ESCAPE_COST;
	return {
		state: withPlayer(state, trapped, {
			phase: "escape-choice",
			roll: dice,
			autoPayFailed,
		}),
		dice,
		path: [],
		events: [],
		from: player.position,
		to: player.position,
	};
}

/** Rolls 2d6 using the supplied RNG and synchronously settles the engine state. */
export function rollDiceAndMove(state: GameState, rng: Rng): RollResult {
	if (state.turn.phase !== "awaiting-roll") {
		throw new Error("A roll is already resolved; end the turn or choose an escape.");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Active player does not exist.");
	const dice = makeDice(rollDie(rng), rollDie(rng));
	if (player.inBlackHole) return trappedRoll(state, player, dice);
	const outcome = resolveMovement(player, dice, "roll");
	return completedResult(state, dice, outcome, player.position);
}

/** Pays the canonical fuel cost and reuses the failed trapped roll to escape. */
export function payBlackHoleEscape(state: GameState): RollResult {
	if (state.turn.phase !== "escape-choice") {
		throw new Error("There is no failed trapped roll available to pay.");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player?.inBlackHole) throw new Error("The active player is not trapped.");
	if (player.credits < BLACK_HOLE_ESCAPE_COST) {
		throw new RangeError("Insufficient credits for Event Horizon thruster fuel.");
	}
	const paid = {
		...player,
		credits: player.credits - BLACK_HOLE_ESCAPE_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	const outcome = resolveMovement(paid, state.turn.roll, "escape", {
		method: "paid",
		cost: BLACK_HOLE_ESCAPE_COST,
	});
	return completedResult(state, state.turn.roll, outcome, player.position, {
		method: "paid",
		cost: BLACK_HOLE_ESCAPE_COST,
	});
}

/** Ends a resolved turn. A failed trapped roll may forfeit its paid escape. */
export function endTurn(state: GameState): GameState {
	if (state.turn.phase === "awaiting-roll") {
		throw new Error("Roll the dice before ending the turn.");
	}
	const nextPlayer = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: nextPlayer,
		round: nextPlayer === 0 ? state.round + 1 : state.round,
		turn: { phase: "awaiting-roll" },
	};
}
