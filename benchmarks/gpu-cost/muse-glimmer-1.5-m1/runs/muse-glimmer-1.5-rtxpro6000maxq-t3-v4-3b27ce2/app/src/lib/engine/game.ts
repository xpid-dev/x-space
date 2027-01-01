import { BLACK_HOLE_ESCAPE_COST, BOARD_SIZE, EARTH_GRANT } from "./board";
import type { GameState, HullId, MoveEvent, MoveResult, Player } from "./types";

export const PLAYER_DEFS: readonly { name: string; hull: HullId; livery: string }[] = [
	{ name: "VANGUARD-1", hull: "vanguard", livery: "#4be1ff" },
	{ name: "CASSINI-2", hull: "cassini", livery: "#ffb84d" },
	{ name: "HELIOS-3", hull: "helios", livery: "#4fe3a5" },
	{ name: "AEGIS-4", hull: "aegis", livery: "#8f7bff" },
];

export function createGame(playerCount: 2 | 3 | 4): GameState {
	if (playerCount < 2 || playerCount > 4 || playerCount % 1 !== 0) {
		throw new RangeError(`playerCount must be 2, 3 or 4, got ${playerCount}`);
	}
	return {
		players: PLAYER_DEFS.slice(0, playerCount).map((def, id) => ({
			id,
			name: def.name,
			hull: def.hull,
			livery: def.livery,
			position: 0,
			credits: 1500,
			inBlackHole: false,
			blackHoleTurns: 0,
		})),
		currentPlayerIndex: 0,
		dice: null,
		round: 1,
	};
}

function clone(state: GameState): GameState {
	return {
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: state.currentPlayerIndex,
		dice: state.dice ? [...state.dice] : null,
		round: state.round,
	};
}

function validateDice(dice: readonly [number, number]): void {
	const d0 = dice[0];
	const d1 = dice[1];
	if (d0 % 1 !== 0 || d1 % 1 !== 0 || d0 < 1 || d0 > 6 || d1 < 1 || d1 > 6) {
		throw new RangeError(`Dice values must be integers 1-6, got ${String(d0)},${String(d1)}`);
	}
}

function rollWithRng(rng: () => number): [number, number] {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)] as [number, number];
}

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("No active player");
	return player;
}

/**
 * Move protocol: rollDiceAndMove settles the move but does NOT advance the
 * turn — the caller follows with endTurn(). endTurn() advances
 * currentPlayerIndex, increments round on wrap, and clears dice.
 */
export function rollDiceAndMove(
	state: GameState,
	dice?: [number, number],
	rng?: () => number,
): MoveResult {
	if (!dice && !rng) {
		throw new RangeError("rollDiceAndMove requires injected dice or an rng function");
	}
	const roll: [number, number] = dice ? [dice[0], dice[1]] : rollWithRng(rng as () => number);
	validateDice(roll);
	const next = clone(state);
	const player = activePlayer(next);
	const d0 = roll[0];
	const d1 = roll[1];
	const events: MoveEvent[] = [
		{ kind: "dice", message: `${player.name} rolls ${d0} + ${d1} = ${d0 + d1}`, amount: d0 + d1 },
	];
	next.dice = [d0, d1];
	const total = d0 + d1;
	const isDoubles = d0 === d1;

	// Trapped: doubles free + move; 3rd failed attempt (blackHoleTurns >= 2)
	// auto-pays 50 CR if affordable; otherwise stay and count the attempt.
	if (player.inBlackHole) {
		if (!isDoubles && player.blackHoleTurns < 2) {
			player.blackHoleTurns += 1;
			events.push({
				kind: "trapped",
				message: `Event Horizon lock — ${player.name} stays trapped (attempt ${player.blackHoleTurns} of 3)`,
			});
			return { state: next, roll: [d0, d1], path: [player.position], events };
		}
		if (!isDoubles && player.credits < BLACK_HOLE_ESCAPE_COST) {
			player.blackHoleTurns += 1;
			events.push({
				kind: "trapped",
				message: `${player.name} cannot pay 50 CR thruster fuel — still trapped`,
			});
			return { state: next, roll: [d0, d1], path: [player.position], events };
		}
		const paid = !isDoubles;
		if (paid) player.credits -= BLACK_HOLE_ESCAPE_COST;
		player.inBlackHole = false;
		player.blackHoleTurns = 0;
		events.push({
			kind: paid ? "paid-escape" : "black-hole-escape",
			message: paid
				? `${player.name} burns 50 CR thruster fuel and escapes the Event Horizon`
				: `${player.name} rolls doubles and escapes the Event Horizon`,
			amount: paid ? BLACK_HOLE_ESCAPE_COST : undefined,
		});
		// Fall through to a normal move.
	}

	const start = player.position;
	const path: number[] = [];
	for (let step = 1; step <= total; step += 1) path.push((start + step) % BOARD_SIZE);
	if (start + total >= BOARD_SIZE) {
		player.credits += EARTH_GRANT;
		events.push({
			kind: "earth-grant",
			message: `Earth Flyby: +200 CR Mission Grant credited to ${player.name}`,
			amount: EARTH_GRANT,
		});
	}
	let landing = path[path.length - 1] ?? start;

	// Wormhole warp: exactly once, never chained.
	if (landing === 7 || landing === 21) {
		const dest = landing === 7 ? 21 : 7;
		events.push({
			kind: "wormhole",
			message: `${player.name} warped via ${landing === 7 ? "Wormhole Alpha" : "Wormhole Beta"} → Sector ${dest < 10 ? `0${dest}` : `${dest}`}`,
			from: landing,
			to: dest,
		});
		path.push(dest);
		if (dest === 7) {
			player.credits += EARTH_GRANT;
			events.push({
				kind: "earth-grant",
				message: `Earth Flyby: +200 CR Mission Grant credited to ${player.name}`,
				amount: EARTH_GRANT,
			});
		}
		landing = dest;
	}
	if (landing === 14) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({
			kind: "black-hole-capture",
			message: `Event Horizon lock — ${player.name} trapped in the Black Hole`,
			to: 14,
		});
	}
	player.position = landing;
	return { state: next, roll: [d0, d1], path, events };
}

/** Voluntary paid escape. No-op (equal new state) if not trapped or unaffordable. */
export function escapeBlackHole(state: GameState): GameState {
	const next = clone(state);
	const player = activePlayer(next);
	if (!player.inBlackHole || player.credits < BLACK_HOLE_ESCAPE_COST) return next;
	player.credits -= BLACK_HOLE_ESCAPE_COST;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	return next;
}

export function endTurn(state: GameState): GameState {
	const next = clone(state);
	next.currentPlayerIndex = (next.currentPlayerIndex + 1) % next.players.length;
	if (next.currentPlayerIndex === 0) next.round += 1;
	next.dice = null;
	return next;
}
