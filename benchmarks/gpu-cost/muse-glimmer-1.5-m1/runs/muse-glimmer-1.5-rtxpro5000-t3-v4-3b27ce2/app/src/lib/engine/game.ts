import { BLACK_HOLE_ESCAPE_COST, BOARD_SIZE, EARTH_PAYOUT, spaceAt } from "./board";
import {
	type GameEvent,
	type GameState,
	HULL_ORDER,
	type Player,
	type PlayerId,
	type RollOutcome,
} from "./types";

export const STARTING_CREDITS = 1500;

export function createGame(playerCount: 2 | 3 | 4): GameState {
	const allowed: readonly number[] = [2, 3, 4];
	if (allowed.indexOf(playerCount) === -1) {
		throw new RangeError(`playerCount must be 2, 3, or 4; got ${String(playerCount)}`);
	}
	const players: Player[] = HULL_ORDER.slice(0, playerCount).map((hull, i) => ({
		id: i as PlayerId,
		hull,
		name: `Player ${i + 1}`,
		position: 0,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return { players, currentPlayerIndex: 0, lastRoll: null, hasRolled: false };
}

function cloneState(state: GameState): GameState {
	return {
		players: state.players.map((p) => ({ ...p })),
		currentPlayerIndex: state.currentPlayerIndex,
		lastRoll: state.lastRoll ? ([...state.lastRoll] as [number, number]) : null,
		hasRolled: state.hasRolled,
	};
}

function validateDie(value: number, label: string): void {
	if (value % 1 !== 0 || value < 1 || value > 6) {
		throw new RangeError(`${label} must be an integer 1..6; got ${String(value)}`);
	}
}

function rollFromRng(rng: () => number): [number, number] {
	return [Math.floor(rng() * 6) + 1, Math.floor(rng() * 6) + 1];
}

export function rollDiceAndMove(
	state: GameState,
	opts: { dice?: [number, number]; rng?: () => number },
): RollOutcome {
	if (state.hasRolled) {
		throw new Error("Current player has already rolled; call endTurn before rolling again");
	}
	if (!opts.dice && !opts.rng) {
		throw new Error("rollDiceAndMove requires injected dice or rng");
	}
	const roll: [number, number] = opts.dice ? [...opts.dice] : rollFromRng(opts.rng as () => number);
	validateDie(roll[0], "die 1");
	validateDie(roll[1], "die 2");
	const total = roll[0] + roll[1];
	const doubles = roll[0] === roll[1];
	const next = cloneState(state);
	const p = next.players[state.currentPlayerIndex] as Player;
	const events: GameEvent[] = [{ type: "dice", roll }];
	next.lastRoll = [...roll] as [number, number];
	next.hasRolled = true;

	if (p.inBlackHole && !doubles) {
		p.blackHoleTurns = Math.min(3, p.blackHoleTurns + 1);
		events.push({ type: "escape-rejected", playerId: p.id, reason: "not-doubles" });
		if (p.blackHoleTurns >= 3 && p.credits >= BLACK_HOLE_ESCAPE_COST) {
			p.credits -= BLACK_HOLE_ESCAPE_COST;
			p.inBlackHole = false;
			p.blackHoleTurns = 0;
			events.push({ type: "escaped", playerId: p.id, via: "payment" });
		}
		return { state: next, roll, path: [], events };
	}

	if (p.inBlackHole && doubles) {
		p.inBlackHole = false;
		p.blackHoleTurns = 0;
		events.push({ type: "escaped", playerId: p.id, via: "doubles" });
	}

	const start = p.position;
	const raw = start + total;
	const path: number[] = [];
	for (let step = 1; step <= total; step++) path.push((start + step) % BOARD_SIZE);
	let dest = raw % BOARD_SIZE;
	if (raw >= BOARD_SIZE) {
		p.credits += EARTH_PAYOUT;
		events.push({ type: "passed-earth", playerId: p.id });
	}
	// Single wormhole warp only; warp destinations are never themselves wormholes' triggers.
	const space = spaceAt(dest);
	if (space.kind === "corner" && space.corner === "wormhole-alpha") {
		events.push({ type: "warped", playerId: p.id, from: 7, to: 21 });
		path.push(21);
		dest = 21;
	} else if (space.kind === "corner" && space.corner === "wormhole-beta") {
		p.credits += EARTH_PAYOUT;
		events.push({ type: "passed-earth", playerId: p.id });
		events.push({ type: "warped", playerId: p.id, from: 21, to: 7 });
		path.push(7);
		dest = 7;
	}
	p.position = dest;
	if (dest === 14) {
		p.inBlackHole = true;
		p.blackHoleTurns = 0;
		events.push({ type: "trapped", playerId: p.id });
	}
	return { state: next, roll, path, events };
}

export function endTurn(state: GameState): GameState {
	const next = cloneState(state);
	next.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
	next.hasRolled = false;
	return next;
}

/** Pay fuel to escape the Black Hole. Consumes the turn (must endTurn after). Pure. */
export function payBlackHoleEscape(state: GameState): GameState {
	const player = state.players[state.currentPlayerIndex] as Player;
	if (!player.inBlackHole) throw new Error("Current player is not trapped in the Black Hole");
	if (player.credits < BLACK_HOLE_ESCAPE_COST) {
		throw new Error(`Escape costs ${BLACK_HOLE_ESCAPE_COST} credits; player has ${player.credits}`);
	}
	const next = cloneState(state);
	const p = next.players[state.currentPlayerIndex] as Player;
	p.credits -= BLACK_HOLE_ESCAPE_COST;
	p.inBlackHole = false;
	p.blackHoleTurns = 0;
	next.hasRolled = true;
	return next;
}
