import type {
	ActionResult,
	DiceRoller,
	GameState,
	HullId,
	Player,
	RollEffect,
	RollResult,
} from "./types";
import {
	BLACK_HOLE_AUTO_PAY_ATTEMPT,
	BLACK_HOLE_FUEL_COST,
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_GRANT,
	START_CREDITS,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./types";

/** Default fleet order for 2-4 players (customization arrives in Milestone 3). */
export const FLEET: readonly { name: string; hull: HullId; livery: string }[] = [
	{ name: "VANGUARD-1", hull: "vanguard", livery: "#4be1ff" },
	{ name: "CASSINI-2", hull: "cassini", livery: "#ffb84d" },
	{ name: "HELIOS-3", hull: "helios", livery: "#4fe3a5" },
	{ name: "AEGIS-4", hull: "aegis", livery: "#8f7bff" },
];

function clonePlayers(players: Player[]): Player[] {
	return players.map((p) => ({ ...p }));
}

function withPlayer(state: GameState, updated: Player): GameState {
	const players = clonePlayers(state.players);
	players[state.currentPlayerIndex] = updated;
	return { ...state, players };
}

export function createGame(playerCount: 2 | 3 | 4, startCredits = START_CREDITS): GameState {
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`playerCount must be 2, 3, or 4; got ${playerCount}`);
	}
	const players: Player[] = FLEET.slice(0, playerCount).map((fleet, id) => ({
		id,
		name: fleet.name,
		hull: fleet.hull,
		livery: fleet.livery,
		position: 0,
		credits: startCredits,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return {
		players,
		currentPlayerIndex: 0,
		phase: "awaiting-roll",
		lastRoll: null,
		lastPath: [],
		log: ["Mission launched. All ships docked at Earth (Sector 00)."],
	};
}

function validateDice(dice: readonly [number, number]): void {
	const [a, b] = dice;
	if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || a > 6 || b < 1 || b > 6) {
		throw new RangeError(`Dice values must be integers 1-6; got [${a}, ${b}]`);
	}
}

/** Resolve a dice move from `from`; returns stepped path, landing, Earth grant. */
function stepPath(from: number, roll: number): { path: number[]; grant: boolean } {
	const path: number[] = [];
	let grant = false;
	let pos = from;
	for (let i = 0; i < roll; i++) {
		pos = (pos + 1) % BOARD_SIZE;
		path.push(pos);
		if (pos === 0) grant = true;
	}
	return { path, grant };
}

function lastOf(path: number[]): number {
	const last = path[path.length - 1];
	if (last === undefined) throw new Error("dice path is empty");
	return last;
}

function currentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("currentPlayerIndex out of range");
	return player;
}

/** Apply landing resolution (wormhole warp / Black Hole trap) to a landed player. */
function finishWarpEffects(
	player: Player,
	landing: number,
	effects: RollEffect[],
	logLines: string[],
): Player {
	if (landing === WORMHOLE_ALPHA_INDEX || landing === WORMHOLE_BETA_INDEX) {
		const from = landing;
		const to = from === WORMHOLE_ALPHA_INDEX ? WORMHOLE_BETA_INDEX : WORMHOLE_ALPHA_INDEX;
		const earthGrant = from === WORMHOLE_BETA_INDEX;
		effects.push({ type: "warp", from, to, earthGrant });
		logLines.push(
			`${player.name} warped via ${from === 7 ? "Wormhole Alpha" : "Wormhole Beta"} → Sector ${to}`,
		);
		if (earthGrant) {
			logLines.push("Earth Flyby: +200 CR Mission Grant credited");
		}
	}
	if (landing === BLACK_HOLE_INDEX) {
		effects.push({ type: "trapped" });
		logLines.push(
			`${player.name} locked in the Event Horizon — roll doubles or burn 50 CR thruster fuel`,
		);
		return { ...player, position: landing, inBlackHole: true, blackHoleTurns: 0 };
	}
	if (landing === WORMHOLE_ALPHA_INDEX || landing === WORMHOLE_BETA_INDEX) {
		const to = landing === WORMHOLE_ALPHA_INDEX ? WORMHOLE_BETA_INDEX : WORMHOLE_ALPHA_INDEX;
		return {
			...player,
			position: to,
			credits: player.credits + (landing === WORMHOLE_BETA_INDEX ? EARTH_GRANT : 0),
		};
	}
	return { ...player, position: landing };
}

export function rollDiceAndMove(state: GameState, rollDice: DiceRoller): RollResult {
	if (state.phase !== "awaiting-roll") {
		return { state, accepted: false, dice: null, path: [], effects: [] };
	}
	const dice = rollDice();
	validateDice(dice);
	const [d1, d2] = dice;
	const roll = d1 + d2;
	const player = currentPlayer(state);
	const effects: RollEffect[] = [];
	const logLines: string[] = [];
	const isDoubles = d1 === d2;

	if (player.inBlackHole) {
		if (!isDoubles) {
			// Failed escape attempt. On the 3rd (and every later) attempt, auto-pay
			// fuel if affordable; otherwise the ship stays trapped and retries.
			const attempts = player.blackHoleTurns + 1;
			let updated: Player = { ...player, blackHoleTurns: attempts };
			if (attempts >= BLACK_HOLE_AUTO_PAY_ATTEMPT && player.credits >= BLACK_HOLE_FUEL_COST) {
				updated = {
					...updated,
					credits: player.credits - BLACK_HOLE_FUEL_COST,
					inBlackHole: false,
					blackHoleTurns: 0,
				};
				effects.push({ type: "fuel-auto-pay", amount: BLACK_HOLE_FUEL_COST });
				effects.push({ type: "escaped", via: "fuel" });
				logLines.push(
					`${player.name} auto-paid ${BLACK_HOLE_FUEL_COST} CR thruster fuel — clear of the Black Hole`,
				);
			} else {
				effects.push({ type: "failed-escape" });
				logLines.push(
					`${player.name} failed escape attempt ${attempts} — ${player.credits >= BLACK_HOLE_FUEL_COST ? "burn fuel or roll doubles" : "insufficient fuel credits"}`,
				);
			}
			const next = withPlayer(state, updated);
			return {
				state: {
					...next,
					phase: "awaiting-end-turn",
					lastRoll: dice,
					lastPath: [],
					log: [...state.log, ...logLines],
				},
				accepted: true,
				dice,
				path: [],
				effects,
			};
		}
		// Doubles: escape, then move normally from the Black Hole.
		effects.push({ type: "escaped", via: "doubles" });
		logLines.push(`${player.name} rolled doubles — escaped the Black Hole`);
		const { path, grant } = stepPath(BLACK_HOLE_INDEX, roll);
		if (grant) {
			effects.push({
				type: "earth-grant",
				amount: EARTH_GRANT,
				via: lastOf(path) === 0 ? "land" : "pass",
			});
		}
		const landing = lastOf(path);
		let moved: Player = {
			...player,
			inBlackHole: false,
			blackHoleTurns: 0,
			credits: player.credits + (grant ? EARTH_GRANT : 0),
		};
		moved = finishWarpEffects(moved, landing, effects, logLines);
		logLines.push(`${player.name} advanced ${roll} sectors → Sector ${moved.position}`);
		const next = withPlayer(state, moved);
		return {
			state: {
				...next,
				phase: "awaiting-end-turn",
				lastRoll: dice,
				lastPath: path,
				log: [...state.log, ...logLines],
			},
			accepted: true,
			dice,
			path,
			effects,
		};
	}

	const { path, grant } = stepPath(player.position, roll);
	if (grant) {
		effects.push({
			type: "earth-grant",
			amount: EARTH_GRANT,
			via: lastOf(path) === 0 ? "land" : "pass",
		});
		logLines.push("Earth Flyby: +200 CR Mission Grant credited");
	}
	const landing = lastOf(path);
	let moved: Player = { ...player, credits: player.credits + (grant ? EARTH_GRANT : 0) };
	moved = finishWarpEffects(moved, landing, effects, logLines);
	logLines.push(`${player.name} rolled ${roll} → Sector ${moved.position}`);
	const next = withPlayer(state, moved);
	return {
		state: {
			...next,
			phase: "awaiting-end-turn",
			lastRoll: dice,
			lastPath: path,
			log: [...state.log, ...logLines],
		},
		accepted: true,
		dice,
		path,
		effects,
	};
}

/** Voluntary fuel escape: deduct 50 CR, clear the trap, no movement this turn. */
export function payBlackHoleFuel(state: GameState): ActionResult {
	if (state.phase !== "awaiting-roll") return { state, accepted: false };
	const player = currentPlayer(state);
	if (!player.inBlackHole || player.credits < BLACK_HOLE_FUEL_COST) {
		return { state, accepted: false };
	}
	const updated: Player = {
		...player,
		credits: player.credits - BLACK_HOLE_FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	const next = withPlayer(state, updated);
	return {
		state: {
			...next,
			phase: "awaiting-end-turn",
			log: [
				...state.log,
				`${player.name} burned ${BLACK_HOLE_FUEL_COST} CR thruster fuel — clear of the Black Hole`,
			],
		},
		accepted: true,
	};
}

export function endTurn(state: GameState): ActionResult {
	if (state.phase !== "awaiting-end-turn") return { state, accepted: false };
	const nextIndex = (state.currentPlayerIndex + 1) % state.players.length;
	return {
		state: {
			...state,
			currentPlayerIndex: nextIndex,
			phase: "awaiting-roll",
			lastRoll: null,
			lastPath: [],
		},
		accepted: true,
	};
}
