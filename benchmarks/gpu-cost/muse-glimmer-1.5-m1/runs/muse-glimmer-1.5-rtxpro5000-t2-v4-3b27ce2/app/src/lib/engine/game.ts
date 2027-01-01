import {
	BLACK_HOLE_AUTO_PAY_TURNS,
	BLACK_HOLE_ESCAPE_COST,
	BOARD_SIZE,
	EARTH_GRANT,
	STARTING_CREDITS,
	spaceAt,
	WORMHOLE_SHIFT,
} from "./board";
import type { DiceRoll, DiceRoller, GameState, Player, RollResult } from "./types";

export const HULLS: { id: Player["hull"]; name: string; color: string }[] = [
	{ id: "vanguard", name: "Vanguard", color: "#4be1ff" },
	{ id: "cassini", name: "Cassini", color: "#4fe3a5" },
	{ id: "helios", name: "Helios", color: "#ffb84d" },
	{ id: "aegis", name: "Aegis", color: "#c59bff" },
];

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4, got ${playerCount}`);
	}
	const players: Player[] = HULLS.slice(0, playerCount).map((hull, id) => ({
		id,
		name: hull.name,
		hull: hull.id,
		color: hull.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, dice: null, turnCount: 0 };
}

function defaultRoller(): [number, number] {
	// Production entropy source; tests always inject a deterministic roller.
	const bytes = new Uint8Array(2);
	globalThis.crypto.getRandomValues(bytes);
	const first = bytes[0] ?? 0;
	const second = bytes[1] ?? 0;
	return [1 + (first % 6), 1 + (second % 6)];
}

function validateDice(dice: unknown): asserts dice is [number, number] {
	if (
		!Array.isArray(dice) ||
		dice.length !== 2 ||
		!dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6)
	) {
		throw new RangeError(`Dice roll must be two integers in 1..6, got ${JSON.stringify(dice)}`);
	}
}

function cloneState(state: GameState): GameState {
	return {
		...state,
		players: state.players.map((p) => ({ ...p })),
		dice: state.dice ? { ...state.dice } : null,
	};
}

/** Advance `from` by `steps` spaces, recording every stepped space. */
function steppedPath(from: number, steps: number): number[] {
	const path: number[] = [];
	for (let i = 1; i <= steps; i++) path.push((from + i) % BOARD_SIZE);
	return path;
}

export function rollDiceAndMove(state: GameState, roller: DiceRoller = defaultRoller): RollResult {
	const roll = roller();
	validateDice(roll);
	return applyRoll(state, roll);
}
function applyRoll(state: GameState, roll: [number, number]): RollResult {
	const dice: DiceRoll = {
		dice: [roll[0], roll[1]],
		total: roll[0] + roll[1],
		doubles: roll[0] === roll[1],
	};
	const next = cloneState(state);
	const player = next.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("No current player");
	next.dice = dice;
	next.turnCount = state.turnCount + 1;

	// Trapped in the Black Hole.
	if (player.inBlackHole) {
		if (dice.doubles) {
			// Doubles takes precedence: free and move by the roll, no fee.
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			return movePlayer(next, player, dice, { escaped: true, autoPaid: false });
		}
		player.blackHoleTurns += 1;
		if (
			player.blackHoleTurns >= BLACK_HOLE_AUTO_PAY_TURNS &&
			player.credits >= BLACK_HOLE_ESCAPE_COST
		) {
			player.credits -= BLACK_HOLE_ESCAPE_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			return {
				state: next,
				dice,
				path: [player.position],
				warpedFrom: null,
				earthGrant: 0,
				trapped: false,
				escaped: false,
				autoPaid: true,
			};
		}
		// Stay trapped (auto-pay unaffordable retries on later rolls).
		return {
			state: next,
			dice,
			path: [player.position],
			warpedFrom: null,
			earthGrant: 0,
			trapped: true,
			escaped: false,
			autoPaid: false,
		};
	}
	return movePlayer(next, player, dice, { escaped: false, autoPaid: false });
}

function movePlayer(
	next: GameState,
	player: Player,
	dice: DiceRoll,
	flags: { escaped: boolean; autoPaid: boolean },
): RollResult {
	const from = player.position;
	const path = steppedPath(from, dice.total);
	const landing = path[path.length - 1] ?? from;
	let earthGrant = 0;
	if (from + dice.total >= BOARD_SIZE) earthGrant += EARTH_GRANT;

	let finalPos = landing;
	let warpedFrom: number | null = null;
	const landed = spaceAt(landing);
	if (landed.kind === "wormhole") {
		warpedFrom = landing;
		finalPos = (landing + WORMHOLE_SHIFT) % BOARD_SIZE;
		// Warping 21 -> 7 passes Earth; warping 7 -> 21 does not. Never re-warp (single-shot).
		if (landing + WORMHOLE_SHIFT >= BOARD_SIZE) earthGrant += EARTH_GRANT;
	}
	player.position = finalPos;
	player.credits += earthGrant;
	let trapped = false;
	if (spaceAt(finalPos).kind === "blackhole") {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		trapped = true;
	}
	return {
		state: next,
		dice,
		path,
		warpedFrom,
		earthGrant,
		trapped,
		escaped: flags.escaped,
		autoPaid: flags.autoPaid,
	};
}

export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("No current player");
	if (!player.inBlackHole) throw new Error("Player is not trapped in the Black Hole");
	if (player.credits < BLACK_HOLE_ESCAPE_COST) {
		throw new Error(
			`Insufficient credits for Black Hole escape (needs ${BLACK_HOLE_ESCAPE_COST} CR)`,
		);
	}
	const next = cloneState(state);
	const p = next.players[state.currentPlayerIndex];
	if (!p) throw new RangeError("No current player");
	p.credits -= BLACK_HOLE_ESCAPE_COST;
	p.inBlackHole = false;
	p.blackHoleTurns = 0;
	return next;
}

export function endTurn(state: GameState): GameState {
	const next = cloneState(state);
	next.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
	next.dice = null;
	return next;
}
