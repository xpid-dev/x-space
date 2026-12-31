import { BOARD_SIZE, CORNER_INDICES } from "./board";
import type { GameState, HullClass, Player, Rng, TurnEvent, TurnResult } from "./types";
import { rollDie } from "./types";

/** Mission grants and hazard costs — documented M1 defaults (two-way doors). */
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;
export const STARTING_CREDITS = 1500;
/** Trapped turns served before the bank auto-pays fuel. */
export const BLACKHOLE_AUTO_PAY_TURNS = 3;

const HULLS: readonly HullClass[] = ["vanguard", "cassini", "helios", "aegis"];

/** Wrap a ring index into 0–27. */
export function wrap(index: number): number {
	return ((index % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
}

/**
 * Create a fresh match. Players start on Earth (space 0) with starting credits.
 * Throws for player counts outside 2–4.
 */
export function createGame(playerCount: number): GameState {
	if (playerCount !== 2 && playerCount !== 3 && playerCount !== 4) {
		throw new Error(`Invalid player count: ${playerCount} (expected 2, 3, or 4)`);
	}
	const players: Player[] = [];
	for (let i = 0; i < playerCount; i += 1) {
		const hull = HULLS[i];
		if (!hull) throw new Error("Hull roster invariant violated");
		players.push({
			id: `p${i + 1}`,
			name: `Commander ${i + 1}`,
			hull,
			credits: STARTING_CREDITS,
			position: CORNER_INDICES.earth,
			inBlackHole: false,
			blackHoleTurns: 0,
			eliminated: false,
		});
	}
	return { players, currentPlayerIndex: 0, turnNumber: 1, phase: "awaiting-roll" };
}

/** Deep-ish clone of state that is safe to mutate locally (players are flat). */
function cloneState(state: GameState): GameState {
	return {
		...state,
		players: state.players.map((player) => ({ ...player })),
	};
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("Game state invariant violated: no active player");
	return player;
}

/**
 * Decide a trapped player's outcome (no credit math here — the caller owns
 * `creditsDelta` so fuel is never deducted twice). Rules (M1, roll-only):
 * - doubles free the player at no cost;
 * - on the 3rd trapped turn the bank auto-pays fuel (credits clamp ≥ 0);
 * - otherwise pay 50 CR fuel when affordable (credits ≥ FUEL_COST);
 * - otherwise the ship stays trapped and blackHoleTurns increments.
 */
function resolveTrappedTurn(
	player: Player,
	isDoubles: boolean,
): "doubles" | "fuel" | "auto-fuel" | "stuck" {
	if (isDoubles) {
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		return "doubles";
	}
	if (player.blackHoleTurns + 1 >= BLACKHOLE_AUTO_PAY_TURNS) {
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		return "auto-fuel";
	}
	if (player.credits >= FUEL_COST) {
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		return "fuel";
	}
	player.blackHoleTurns += 1;
	return "stuck";
}

/**
 * Roll 2d6 and move the active player. Pure: the input state is never mutated.
 * Returns the next state plus a `TurnResult` describing every beat the
 * view-layer choreography needs (path, warp, capture, escape, Earth grant).
 */
export function rollDiceAndMove(
	state: GameState,
	rng: Rng,
): { state: GameState; result: TurnResult } {
	if (state.phase !== "awaiting-roll") {
		throw new Error(`Invalid phase for roll: ${state.phase}`);
	}
	const next = cloneState(state);
	const player = activePlayer(next);
	const from = player.position;
	const d1 = rollDie(rng);
	const d2 = rollDie(rng);
	const dice: [number, number] = [d1, d2];
	const total = dice[0] + dice[1];
	const isDoubles = dice[0] === dice[1];
	const events: TurnEvent[] = [];
	let creditsDelta = 0;
	const path: number[] = [];
	let landed: number;

	if (player.inBlackHole) {
		const resolution = resolveTrappedTurn(player, isDoubles);
		if (resolution !== "stuck") {
			events.push({ type: "blackhole-escape", method: resolution });
			if (resolution === "fuel") creditsDelta -= FUEL_COST;
			if (resolution === "auto-fuel") creditsDelta -= Math.min(FUEL_COST, player.credits);
		}
		if (resolution === "stuck") {
			events.push({ type: "blackhole-stuck" });
			next.phase = "awaiting-end";
			return {
				state: next,
				result: {
					playerId: player.id,
					dice: { dice, total, isDoubles },
					from,
					path,
					landed: from,
					events,
					creditsDelta,
				},
			};
		}
	}

	// Step-by-step clockwise path (the choreography contract).
	for (let step = 1; step <= total; step += 1) {
		path.push(wrap(from + step));
	}
	landed = path[path.length - 1] ?? from;
	player.position = landed;

	// Earth Mission Grant: pass or land on Space 0.
	let granted = path.includes(CORNER_INDICES.earth) || landed === CORNER_INDICES.earth;

	// Wormhole Warp: at most one warp per move; the warp destination is never
	// re-evaluated (no 7↔21 chaining). Beta → Alpha passes Earth, granting +200
	// only when the walk did not already grant (never double-pay).
	if (landed === CORNER_INDICES.wormholeAlpha) {
		player.position = wrap(landed + BOARD_SIZE / 2);
		events.push({ type: "wormhole-warp", from: landed, to: player.position });
		landed = player.position;
	} else if (landed === CORNER_INDICES.wormholeBeta) {
		const destination = wrap(landed + BOARD_SIZE / 2);
		events.push({ type: "wormhole-warp", from: landed, to: destination });
		player.position = destination;
		landed = destination;
		// Beta → Alpha passes Earth: grant once via the shared grant block below.
		granted = true;
	}
	if (granted) {
		events.push({ type: "earth-grant", amount: EARTH_GRANT });
		creditsDelta += EARTH_GRANT;
	}
	player.credits += creditsDelta;

	// Black Hole capture on the final space.
	if (landed === CORNER_INDICES.blackhole) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({ type: "blackhole-capture" });
	}

	next.phase = "awaiting-end";
	return {
		state: next,
		result: {
			playerId: player.id,
			dice: { dice, total, isDoubles },
			from,
			path,
			landed,
			events,
			creditsDelta,
		},
	};
}

/** Advance to the next non-eliminated player and reset the phase. */
export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end") {
		throw new Error(`Invalid phase for endTurn: ${state.phase}`);
	}
	const next = cloneState(state);
	const count = next.players.length;
	let index = next.currentPlayerIndex;
	for (let i = 0; i < count; i += 1) {
		index = (index + 1) % count;
		const candidate = next.players[index];
		if (candidate && !candidate.eliminated) break;
	}
	next.currentPlayerIndex = index;
	next.turnNumber += 1;
	next.phase = "awaiting-roll";
	return next;
}
