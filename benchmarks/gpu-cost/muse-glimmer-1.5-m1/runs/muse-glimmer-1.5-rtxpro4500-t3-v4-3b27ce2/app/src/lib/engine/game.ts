import { BOARD_SIZE, EARTH_GRANT, FUEL_COST, STARTING_CREDITS } from "./board";
import type { GameEvent, GameState, Player } from "./types";

export interface RollOptions {
	/** Forced dice, used by tests and the E2E determinism seam. Takes precedence over `rng`. */
	dice?: [number, number];
	/** Injectable RNG returning values in [0, 1); called twice, once per die. */
	rng?: () => number;
}

function clonePlayers(players: Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

function validateDie(value: unknown, label: string): asserts value is number {
	if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 6) {
		throw new RangeError(`${label} must be an integer from 1 to 6, got ${String(value)}`);
	}
}

function rollDice(opts: RollOptions): [number, number] {
	if (opts.dice !== undefined) {
		validateDie(opts.dice[0], "dice[0]");
		validateDie(opts.dice[1], "dice[1]");
		return [opts.dice[0], opts.dice[1]];
	}
	if (opts.rng === undefined) {
		throw new RangeError("rollDiceAndMove requires explicit dice or an injectable rng");
	}
	const rng = opts.rng;
	const draw = (): number => {
		const v = rng();
		if (!(v >= 0 && v < 1)) {
			throw new RangeError(`rng() must return a value in [0, 1), got ${v}`);
		}
		return Math.floor(v * 6) + 1;
	};
	return [draw(), draw()];
}

export function createGame(playerCount: number): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4, got ${playerCount}`);
	}
	return {
		players: Array.from({ length: playerCount }, (_: unknown, index: number) => ({
			index,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		phase: "awaiting-roll",
		lastRoll: null,
		lastEvents: [],
	};
}

function freeFromBlackHole(
	player: Player,
	events: GameEvent[],
	method: "doubles" | "paid" | "auto-pay",
): void {
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	events.push({ type: "black-hole-escape", playerIndex: player.index, method });
}

function payFuel(player: Player, events: GameEvent[], method: "paid" | "auto-pay"): boolean {
	if (player.credits < FUEL_COST) return false;
	player.credits -= FUEL_COST;
	freeFromBlackHole(player, events, method);
	return true;
}

/** Resolve a dice-landing: warp (never chained), Earth grant on Beta warp, Black Hole trap. */
function resolveLanding(player: Player, events: GameEvent[]): void {
	if (player.position === 7) {
		events.push({ type: "warp", playerIndex: player.index, from: 7, to: 21 });
		player.position = 21;
	} else if (player.position === 21) {
		player.credits += EARTH_GRANT;
		events.push({ type: "earth-payout", playerIndex: player.index, amount: EARTH_GRANT });
		events.push({ type: "warp", playerIndex: player.index, from: 21, to: 7 });
		player.position = 7;
	} else if (player.position === 14) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({ type: "black-hole-capture", playerIndex: player.index });
	}
}

function moveForward(player: Player, total: number, events: GameEvent[]): void {
	const start = player.position;
	const crossedEarth = start + total >= BOARD_SIZE;
	for (let i = 1; i <= total; i++) {
		const from = (start + i - 1) % BOARD_SIZE;
		const to = (start + i) % BOARD_SIZE;
		events.push({ type: "step", playerIndex: player.index, from, to });
	}
	player.position = (start + total) % BOARD_SIZE;
	if (crossedEarth) {
		player.credits += EARTH_GRANT;
		events.push({ type: "earth-payout", playerIndex: player.index, amount: EARTH_GRANT });
	}
	resolveLanding(player, events);
}

export function rollDiceAndMove(state: GameState, opts: RollOptions = {}): GameState {
	if (state.phase !== "awaiting-roll") return state;
	const dice = rollDice(opts);
	const total = dice[0] + dice[1];
	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex];
	if (player === undefined) throw new RangeError("currentPlayerIndex out of range");
	const events: GameEvent[] = [{ type: "roll", playerIndex: player.index, dice }];

	if (player.inBlackHole) {
		if (dice[0] === dice[1]) {
			freeFromBlackHole(player, events, "doubles");
			moveForward(player, total, events);
		} else {
			player.blackHoleTurns += 1;
			if (player.blackHoleTurns >= 3) {
				// Auto-pay attempt on the 3rd failed escape roll (and any later one).
				if (payFuel(player, events, "auto-pay")) {
					moveForward(player, total, events);
				} else {
					events.push({
						type: "black-hole-failed",
						playerIndex: player.index,
						turns: player.blackHoleTurns,
					});
				}
			} else {
				events.push({
					type: "black-hole-failed",
					playerIndex: player.index,
					turns: player.blackHoleTurns,
				});
			}
		}
	} else {
		moveForward(player, total, events);
	}

	return { ...state, players, phase: "awaiting-end-turn", lastRoll: dice, lastEvents: events };
}

/** Pay fuel credits to escape the Black Hole without moving. Awaiting-roll, trapped, solvent only. */
export function escapeBlackHole(state: GameState): GameState {
	if (state.phase !== "awaiting-roll") return state;
	const player = state.players[state.currentPlayerIndex];
	if (player === undefined || !player.inBlackHole || player.credits < FUEL_COST) return state;
	const players = clonePlayers(state.players);
	const current = players[state.currentPlayerIndex];
	if (current === undefined) return state;
	const events: GameEvent[] = [];
	if (!payFuel(current, events, "paid")) return state;
	return { ...state, players, lastEvents: events };
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end-turn") return state;
	return {
		...state,
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		phase: "awaiting-roll",
		lastRoll: null,
		lastEvents: [],
	};
}
