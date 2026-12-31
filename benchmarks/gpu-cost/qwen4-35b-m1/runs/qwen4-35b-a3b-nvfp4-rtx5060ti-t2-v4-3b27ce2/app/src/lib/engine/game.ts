/**
 * Pure, synchronous movement engine. No Svelte/DOM/browser globals — every
 * rule lives here and nowhere else (docs/ENGINEERING.md §1). The view layer
 * animates toward settled state; it never recomputes rules.
 *
 * Documented M1 rule decisions (two-way doors, see docs/ENGINEERING.md §1):
 * - Dice are injected via `rng`; the engine never touches Math.random.
 * - Black Hole: a trapped turn rolled non-doubles opens the
 *   `blackhole-choice` phase (burn 50 CR fuel — moving with the dice already
 *   rolled — or hold orbit). The 3rd trapped turn auto-pays fuel. Doubles
 *   always free the ship immediately and move it. `blackHoleTurns`
 *   increments per trapped non-doubles turn.
 * - `escapeBlackHole` is fuel-only; doubles escape lives solely in
 *   `rollDiceAndMove` (single source of truth for that rule).
 * - Fuel payment clamps to available credits (defensive; unreachable in M1
 *   because nothing else spends).
 * - Wormhole warps are one-shot per move: warping into the paired corner
 *   never re-triggers (21 -> 7 lands on Wormhole Alpha and stays).
 * - Doubles grant no extra roll outside the Black Hole (spec is silent).
 */
import {
	BLACKHOLE_AUTO_PAY_TURNS,
	BLACKHOLE_FUEL_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	EARTH_INDEX,
	STARTING_CREDITS,
	spaceAt,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type { DieValue, GameEvent, GameState, HullId, Player, Rng } from "./types";

/** Default fleet callsigns per hull seat (M3 adds custom names). */
export const HULL_CALLSIGNS = ["VANGUARD", "CASSINI", "HELIOS", "AEGIS"] as const;

function rollDie(rng: Rng): DieValue {
	const die = 1 + Math.floor(rng() * 6);
	return die as DieValue;
}

function callsignFor(seat: number): string {
	const callsign = HULL_CALLSIGNS[seat];
	if (callsign === undefined) {
		throw new RangeError(`No hull callsign for seat ${seat}`);
	}
	return callsign;
}

function requirePlayer(players: readonly Player[], index: number): Player {
	const player = players[index];
	if (player === undefined) {
		throw new RangeError(`No player at index ${index}`);
	}
	return player;
}

function withPlayer(players: readonly Player[], index: number, patch: Partial<Player>): Player[] {
	requirePlayer(players, index);
	return players.map((player, i) => (i === index ? { ...player, ...patch } : player));
}

function grantEarth(players: Player[], index: number): Player[] {
	const player = requirePlayer(players, index);
	return withPlayer(players, index, { credits: player.credits + EARTH_GRANT });
}

/**
 * Advance `steps` tiles clockwise from the player's position, resolve the
 * Earth grant (pass or land), the one-shot wormhole warp, and the Black Hole
 * capture. Appends the resulting events.
 */
function applyMove(
	players: readonly Player[],
	index: number,
	steps: number,
	events: GameEvent[],
): Player[] {
	const player = requirePlayer(players, index);
	const from = player.pos;
	const raw = from + steps;
	const crossedEarth = raw >= BOARD_SIZE;
	const landed = raw % BOARD_SIZE;

	const path: number[] = [];
	for (let step = 1; step <= steps; step += 1) {
		path.push((from + step) % BOARD_SIZE);
	}

	let next = withPlayer(players, index, { pos: landed });
	events.push({ type: "moved", player: index, from, to: landed, path });

	if (crossedEarth || landed === EARTH_INDEX) {
		next = grantEarth(next, index);
		events.push({ type: "earth-grant", player: index, amount: EARTH_GRANT });
	}

	const space = spaceAt(landed);
	if (space.kind === "wormhole") {
		const dest = landed === WORMHOLE_ALPHA_INDEX ? WORMHOLE_BETA_INDEX : WORMHOLE_ALPHA_INDEX;
		next = withPlayer(next, index, { pos: dest });
		events.push({ type: "wormhole-warp", player: index, from: landed, to: dest });
		if (dest === WORMHOLE_ALPHA_INDEX) {
			// Beta -> Alpha crosses Earth (21 + 14 = 35): mission grant applies.
			next = grantEarth(next, index);
			events.push({ type: "earth-grant", player: index, amount: EARTH_GRANT });
		}
	} else if (space.kind === "blackhole") {
		next = withPlayer(next, index, { inBlackHole: true, blackHoleTurns: 0 });
		events.push({ type: "blackhole-capture", player: index });
	}
	return next;
}

/** Initialize 2–4 players at Earth with starting credits. */
export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be an integer in [2, 4]; got ${String(playerCount)}`);
	}
	const players: Player[] = [];
	for (let id = 0; id < playerCount; id += 1) {
		players.push({
			id,
			name: callsignFor(id),
			hull: id as HullId,
			pos: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return {
		players,
		currentPlayerIndex: 0,
		dice: null,
		turn: 1,
		phase: "await-roll",
		events: [],
	};
}

/**
 * Roll 2d6 for the active player and resolve the move. Trapped players
 * follow the Black Hole escape rules instead of a normal move.
 */
export function rollDiceAndMove(state: GameState, rng: Rng): GameState {
	if (state.phase !== "await-roll") {
		throw new Error(`rollDiceAndMove requires phase "await-roll"; got "${state.phase}"`);
	}
	const index = state.currentPlayerIndex;
	const player = requirePlayer(state.players, index);
	const dieA = rollDie(rng);
	const dieB = rollDie(rng);
	const total = dieA + dieB;
	const dice: readonly [DieValue, DieValue] = [dieA, dieB];
	const events: GameEvent[] = [{ type: "rolled", player: index, dice, total }];

	if (player.inBlackHole) {
		if (dieA === dieB) {
			let players = withPlayer(state.players, index, {
				inBlackHole: false,
				blackHoleTurns: 0,
			});
			events.push({ type: "blackhole-escape", player: index, method: "doubles" });
			players = applyMove(players, index, total, events);
			return { ...state, players, dice, phase: "await-end", events };
		}
		const trappedTurns = player.blackHoleTurns + 1;
		if (trappedTurns >= BLACKHOLE_AUTO_PAY_TURNS) {
			const cost = Math.min(BLACKHOLE_FUEL_COST, player.credits);
			let players = withPlayer(state.players, index, {
				credits: player.credits - cost,
				inBlackHole: false,
				blackHoleTurns: 0,
			});
			events.push({ type: "fuel-paid", player: index, amount: cost });
			events.push({ type: "blackhole-escape", player: index, method: "fuel" });
			players = applyMove(players, index, total, events);
			return { ...state, players, dice, phase: "await-end", events };
		}
		const players = withPlayer(state.players, index, { blackHoleTurns: trappedTurns });
		return { ...state, players, dice, phase: "blackhole-choice", events };
	}

	const players = applyMove(state.players, index, total, events);
	return { ...state, players, dice, phase: "await-end", events };
}

/**
 * Fuel escape from the `blackhole-choice` phase: burn thruster fuel
 * (min of cost and credits) and move with the dice already rolled.
 */
export function escapeBlackHole(state: GameState): GameState {
	if (state.phase !== "blackhole-choice") {
		throw new Error(`escapeBlackHole requires phase "blackhole-choice"; got "${state.phase}"`);
	}
	const index = state.currentPlayerIndex;
	const player = requirePlayer(state.players, index);
	if (!player.inBlackHole) {
		throw new Error("escapeBlackHole: active player is not trapped");
	}
	if (state.dice === null) {
		throw new Error("escapeBlackHole: no roll recorded to act on");
	}
	const cost = Math.min(BLACKHOLE_FUEL_COST, player.credits);
	const total = state.dice[0] + state.dice[1];
	const events: GameEvent[] = [
		{ type: "fuel-paid", player: index, amount: cost },
		{ type: "blackhole-escape", player: index, method: "fuel" },
	];
	let players = withPlayer(state.players, index, {
		credits: player.credits - cost,
		inBlackHole: false,
		blackHoleTurns: 0,
	});
	players = applyMove(players, index, total, events);
	return { ...state, players, phase: "await-end", events };
}

/**
 * Advance to the next player. Allowed from `await-end` and from
 * `blackhole-choice` (choosing to hold orbit inside the event horizon).
 */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "await-end" && state.phase !== "blackhole-choice") {
		throw new Error(
			`endTurn requires phase "await-end" or "blackhole-choice"; got "${state.phase}"`,
		);
	}
	const index = state.currentPlayerIndex;
	const events: GameEvent[] = [];
	if (state.phase === "blackhole-choice") {
		events.push({ type: "orbit-held", player: index });
	}
	events.push({ type: "turn-ended", player: index });
	return {
		...state,
		currentPlayerIndex: (index + 1) % state.players.length,
		dice: null,
		turn: state.turn + 1,
		phase: "await-roll",
		events,
	};
}
