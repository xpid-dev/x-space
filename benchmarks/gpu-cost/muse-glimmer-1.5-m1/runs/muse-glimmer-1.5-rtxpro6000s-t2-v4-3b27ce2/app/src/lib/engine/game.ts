import { spaceAt } from "./board.js";
import {
	BLACK_HOLE_ESCAPE_COST,
	BOARD_SIZE,
	type DiceRoll,
	EARTH_GRANT,
	type GameState,
	type HullId,
	type Player,
	type RollResult,
	STARTING_CREDITS,
	type TurnEvent,
} from "./types.js";

const HULLS: readonly { hull: HullId; callsign: string; color: string }[] = [
	{ hull: "vanguard", callsign: "VANGUARD-1", color: "#4be1ff" },
	{ hull: "cassini", callsign: "CASSINI-2", color: "#ffb84d" },
	{ hull: "helios", callsign: "HELIOS-3", color: "#ff8a5c" },
	{ hull: "aegis", callsign: "AEGIS-4", color: "#4fe3a5" },
];

function diceFromRng(rng: () => number): DiceRoll {
	return [1 + Math.floor(rng() * 6), 1 + Math.floor(rng() * 6)] as DiceRoll;
}

function validateDice(roll: DiceRoll): void {
	for (const d of roll) {
		if (!Number.isInteger(d) || d < 1 || d > 6) throw new RangeError(`Invalid die value: ${d}`);
	}
}

function clonePlayers(players: Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

export function createGame(playerCount: 2 | 3 | 4): GameState {
	const count: number = playerCount;
	if (count !== 2 && count !== 3 && count !== 4) {
		throw new RangeError(`playerCount must be 2, 3 or 4, got ${playerCount}`);
	}
	const players: Player[] = HULLS.slice(0, count).map((h, i) => ({
		id: `player-${i + 1}`,
		callsign: h.callsign,
		hull: h.hull,
		color: h.color,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, phase: "awaiting-roll" };
}

interface MoveOutcome {
	position: number;
	/** Dice steps only (warp destination handled by caller). */
	steps: number[];
	events: TurnEvent[];
	credits: number;
	trapped: boolean;
}

function applyMove(player: Player, roll: DiceRoll): MoveOutcome {
	const total = roll[0] + roll[1];
	const steps: number[] = [];
	for (let i = 1; i <= total; i++) steps.push((player.position + i) % BOARD_SIZE);
	const landed = steps[steps.length - 1] as number;
	const events: TurnEvent[] = [];
	let credits = player.credits;

	if (player.position + total >= BOARD_SIZE) {
		credits += EARTH_GRANT;
		events.push({ type: "passed-earth" });
	}
	let position = landed;

	// Warp fires once, on exact landing only.
	const warpDest = landed === 7 ? 21 : landed === 21 ? 7 : -1;
	if (warpDest >= 0) {
		position = warpDest;
		events.push({ type: "warp", from: landed, to: warpDest });
		if (landed === 21) {
			credits += EARTH_GRANT;
			events.push({ type: "passed-earth" });
		}
	}
	const destSpace = spaceAt(position);
	const trapped = destSpace.kind === "corner" && destSpace.corner === "black-hole";
	if (trapped) events.push({ type: "black-hole-trapped" });
	events.push({ type: "moved", to: position });
	return { position, steps, events, credits, trapped };
}

/** Dice steps plus the warp destination appended as the final step, if any. */
function warpPath(outcome: MoveOutcome): number[] {
	const path = [...outcome.steps];
	for (const e of outcome.events) {
		if (e.type === "warp") path.push(e.to);
	}
	return path;
}

export function rollDiceAndMove(
	state: GameState,
	dice?: () => DiceRoll,
	rng?: () => number,
): RollResult {
	if (state.phase !== "awaiting-roll") throw new Error("Cannot roll while awaiting end of turn");
	if (!dice && !rng) throw new Error("rollDiceAndMove requires an injected dice or rng function");
	const roll = dice ? dice() : diceFromRng(rng as () => number);
	validateDice(roll);
	const events: TurnEvent[] = [{ type: "dice", roll }];
	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex] as Player;

	if (player.inBlackHole) {
		if (roll[0] === roll[1]) {
			events.push({ type: "black-hole-escaped", method: "doubles" });
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			const outcome = applyMove(player, roll);
			player.position = outcome.position;
			player.credits = outcome.credits;
			if (outcome.trapped) player.inBlackHole = true;
			events.push(...outcome.events);
			return {
				state: {
					players,
					currentPlayerIndex: state.currentPlayerIndex,
					phase: "awaiting-end-turn",
				},
				roll,
				path: warpPath(outcome),
				events,
			};
		}
		player.blackHoleTurns = Math.min(3, player.blackHoleTurns + 1);
		if (player.blackHoleTurns >= 3 && player.credits >= BLACK_HOLE_ESCAPE_COST) {
			events.push({ type: "black-hole-autopaid" });
			player.credits -= BLACK_HOLE_ESCAPE_COST;
			player.inBlackHole = false;
			player.blackHoleTurns = 0;
			const outcome = applyMove(player, roll);
			player.position = outcome.position;
			player.credits = outcome.credits;
			if (outcome.trapped) player.inBlackHole = true;
			events.push(...outcome.events);
			return {
				state: {
					players,
					currentPlayerIndex: state.currentPlayerIndex,
					phase: "awaiting-end-turn",
				},
				roll,
				path: warpPath(outcome),
				events,
			};
		}
		events.push({ type: "black-hole-still-trapped" });
		return {
			state: { players, currentPlayerIndex: state.currentPlayerIndex, phase: "awaiting-end-turn" },
			roll,
			path: [],
			events,
		};
	}

	const outcome = applyMove(player, roll);
	player.position = outcome.position;
	player.credits = outcome.credits;
	if (outcome.trapped) player.inBlackHole = true;
	events.push(...outcome.events);
	return {
		state: { players, currentPlayerIndex: state.currentPlayerIndex, phase: "awaiting-end-turn" },
		roll,
		path: warpPath(outcome),
		events,
	};
}

export function escapeBlackHoleByPayment(state: GameState): GameState {
	if (state.phase !== "awaiting-roll")
		throw new Error("Cannot pay escape while awaiting end of turn");
	const players = clonePlayers(state.players);
	const player = players[state.currentPlayerIndex] as Player;
	if (!player.inBlackHole) throw new Error("Active player is not trapped in the Black Hole");
	if (player.credits < BLACK_HOLE_ESCAPE_COST)
		throw new Error("Insufficient credits to escape the Black Hole");
	player.credits -= BLACK_HOLE_ESCAPE_COST;
	player.inBlackHole = false;
	player.blackHoleTurns = 0;
	return { players, currentPlayerIndex: state.currentPlayerIndex, phase: "awaiting-roll" };
}

export function endTurn(state: GameState): GameState {
	if (state.phase !== "awaiting-end-turn") throw new Error("Cannot end turn before rolling");
	return {
		players: clonePlayers(state.players),
		currentPlayerIndex: (state.currentPlayerIndex + 1) % state.players.length,
		phase: "awaiting-roll",
	};
}
