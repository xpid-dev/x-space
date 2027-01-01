import {
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	type GameState,
	type Player,
	type PlayerCount,
	type RollEvent,
	type RollOutcome,
	STARTING_CREDITS,
} from "./types";

export type Rng = () => number;

function clonePlayers(players: Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

function active(players: Player[], index: number): Player {
	const player = players[index];
	if (!player) throw new Error(`No player at index ${index}`);
	return player;
}

export function createGame(playerCount: PlayerCount): GameState {
	if (![2, 3, 4].includes(playerCount)) {
		throw new RangeError(`playerCount must be 2, 3, or 4 (got ${String(playerCount)})`);
	}
	const players: Player[] = [];
	for (let id = 0; id < playerCount; id += 1) {
		players.push({
			id,
			name: `Player ${id + 1}`,
			position: 0,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
		});
	}
	return { players, currentPlayerIndex: 0, turn: 1, lastRoll: null };
}

/** Voluntary fuel escape: frees a trapped player without moving. `null` if not trapped or unaffordable. */
export function payBlackHoleFuel(state: GameState): GameState | null {
	const player = active(state.players, state.currentPlayerIndex);
	if (!player.inBlackHole || player.credits < BLACK_HOLE_FUEL_COST) return null;
	const players = clonePlayers(state.players);
	const freed = active(players, state.currentPlayerIndex);
	freed.credits -= BLACK_HOLE_FUEL_COST;
	freed.inBlackHole = false;
	freed.blackHoleTurns = 0;
	return { ...state, players };
}

export function rollDiceAndMove(state: GameState, rng: Rng): RollOutcome {
	const dice: [number, number] = [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)];
	const roll = dice[0] + dice[1];
	const isDoubles = dice[0] === dice[1];
	const players = clonePlayers(state.players);
	const player = active(players, state.currentPlayerIndex);
	const events: RollEvent[] = [];
	let path: number[];

	if (player.inBlackHole) {
		if (!isDoubles) {
			player.blackHoleTurns += 1;
			if (player.blackHoleTurns >= 3 && player.credits >= BLACK_HOLE_FUEL_COST) {
				player.credits -= BLACK_HOLE_FUEL_COST;
				player.inBlackHole = false;
				player.blackHoleTurns = 0;
				events.push({ type: "black-hole-escape", method: "fuel-auto" });
				// Fall through to a normal move with the same roll.
			} else {
				// Stay trapped; >=3 keeps retrying auto-pay on later attempts if solvent.
				return {
					state: { ...state, players, lastRoll: dice },
					dice,
					path: [],
					events,
				};
			}
		} else {
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			events.push({ type: "black-hole-escape", method: "doubles" });
		}
	}

	const start = player.position;
	path = [];
	for (let step = 1; step <= roll; step += 1) path.push((start + step) % BOARD_SIZE);
	const landed = path[path.length - 1];
	if (landed === undefined) throw new Error("Roll produced an empty path");
	if (start + roll >= BOARD_SIZE) events.push({ type: "earth-grant" });

	let final = landed;
	if (landed === 7 || landed === 21) {
		if (landed === 7) {
			events.push({ type: "warp", from: 7, to: 21 });
			path = [...path, 21];
			final = 21;
		} else {
			events.push({ type: "warp", from: 21, to: 7 });
			path = [...path, 7];
			events.push({ type: "earth-grant" }); // warp 21→7 passes Earth
			final = 7;
		}
	}

	player.position = final;
	if (events.some((e) => e.type === "earth-grant")) {
		player.credits += EARTH_GRANT * events.filter((e) => e.type === "earth-grant").length;
	}
	if (final === BLACK_HOLE_INDEX) {
		player.inBlackHole = true;
		player.blackHoleTurns = 0;
		events.push({ type: "black-hole-trap" });
	}

	return { state: { ...state, players, lastRoll: dice }, dice, path, events };
}

export function endTurn(state: GameState): GameState {
	const next = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		...state,
		currentPlayerIndex: next,
		turn: state.turn + (next === 0 ? 1 : 0),
		// lastRoll is retained so the HUD can keep showing the previous roll.
	};
}
