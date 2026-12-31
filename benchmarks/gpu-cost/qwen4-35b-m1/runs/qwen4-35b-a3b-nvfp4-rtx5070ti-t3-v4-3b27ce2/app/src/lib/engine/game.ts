/**
 * Pure, headless movement engine for Space Monopoly (Milestone 1).
 *
 * Every transition returns a NEW frozen state — inputs are never mutated.
 * Dice randomness is injected via `rng: () => number`; the default is a
 * seeded PRNG so headless use is fully deterministic (the UI store passes
 * `Math.random` for live play). No Svelte/DOM/timer access (lint-enforced).
 *
 * Documented Milestone 1 rules (two-way-door defaults, ENGINEERING §1):
 * - Starting credits 1500; Earth flyby grant +200 when passing OR landing on 0.
 * - Wormholes: landing on 7 warps to 21 (no grant); landing on 21 warps to 7
 *   and passes Earth (+200). Warps are single-pass — a warped arrival never
 *   re-warps.
 * - Black Hole: landing on 14 traps the ship. On trapped turns, rolling
 *   doubles frees the commander and moves them from 14; otherwise they may
 *   burn 50 CR fuel (before rolling) or, on the 3rd trapped turn, thrusters
 *   auto-ignite. If credits fall short at auto-pay, mission control waives
 *   the deficit (ship is freed with whatever reserves remain) — the game can
 *   never deadlock on the Event Horizon.
 * - `endTurn` ALWAYS advances `currentPlayerIndex` (no phase gating).
 * - No general doubles re-roll in M1 (scope decision; M3 may add twists).
 */
import {
	BLACK_HOLE_INDEX,
	BOARD_SIZE,
	EARTH_INDEX,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "./board";
import type {
	DicePair,
	DispatchEntry,
	DispatchTone,
	GameState,
	HullClass,
	Player,
	PlayerCount,
	Rng,
} from "./types";

export const STARTING_CREDITS = 1500;
export const EARTH_GRANT = 200;
export const FUEL_COST = 50;
/** Trapped turns elapsed before thrusters auto-ignite. */
export const AUTO_PAY_TURN = 3;

/** Default fleet roster — M3 replaces callsigns/liveries with player choices. */
export const DEFAULT_FLEET: readonly { name: string; hull: HullClass; livery: string }[] = [
	{ name: "VANGUARD-1", hull: "vanguard", livery: "#4be1ff" },
	{ name: "CASSINI-2", hull: "cassini", livery: "#4fe3a5" },
	{ name: "HELIOS-3", hull: "helios", livery: "#ffb84d" },
	{ name: "AEGIS-4", hull: "aegis", livery: "#c59bff" },
];

const DEFAULT_SEED = 0x5ace_0420;

/** Deterministic mulberry32 PRNG — the engine's injectable RNG factory. */
export function mulberry32(seed: number): Rng {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

function defaultRng(): Rng {
	return mulberry32(DEFAULT_SEED);
}

function rollDie(rng: Rng): number {
	return 1 + Math.floor(rng() * 6);
}

function freezeState(state: GameState): GameState {
	return Object.freeze({ ...state, players: Object.freeze([...state.players]) });
}

function nextLogId(log: readonly DispatchEntry[]): number {
	const last = log[log.length - 1];
	return last ? last.id + 1 : 0;
}

function appendLog(
	state: GameState,
	entries: readonly { text: string; tone: DispatchTone }[],
): readonly DispatchEntry[] {
	if (entries.length === 0) return state.log;
	let id = nextLogId(state.log);
	const appended = entries.map(({ text, tone }) => ({ id: id++, round: state.round, text, tone }));
	return Object.freeze([...state.log, ...appended]);
}

function currentPlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) {
		throw new Error(`Game state corrupted: no player at index ${state.currentPlayerIndex}`);
	}
	return player;
}

function replacePlayer(
	players: readonly Player[],
	id: number,
	updates: Partial<Player>,
): readonly Player[] {
	return players.map((player) => (player.id === id ? { ...player, ...updates } : player));
}

interface LandingResolution {
	pos: number;
	credits: number;
	inBlackHole: boolean;
	blackHoleTurns: number;
	events: { text: string; tone: DispatchTone }[];
}

/**
 * Resolve where a commander comes to rest after a move leg targeting
 * `target` (pre-modulo, may exceed the ring). Handles the Earth pass grant,
 * single-pass wormhole warps, and Black Hole capture.
 */
function resolveLanding(player: Player, target: number): LandingResolution {
	const events: { text: string; tone: DispatchTone }[] = [];
	const wrapped = target >= BOARD_SIZE;
	let pos = ((target % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
	let credits = player.credits;
	let inBlackHole = player.inBlackHole;
	let blackHoleTurns = player.blackHoleTurns;

	if (wrapped) {
		credits += EARTH_GRANT;
		events.push({
			text: `${player.name} Earth flyby: +${EARTH_GRANT} CR mission grant credited`,
			tone: "grant",
		});
	}

	if (pos === WORMHOLE_ALPHA_INDEX) {
		pos = WORMHOLE_BETA_INDEX;
		events.push({
			text: `${player.name} caught by Wormhole Alpha → warped to Sector 21`,
			tone: "warp",
		});
	} else if (pos === WORMHOLE_BETA_INDEX) {
		pos = WORMHOLE_ALPHA_INDEX;
		credits += EARTH_GRANT;
		events.push({
			text: `${player.name} caught by Wormhole Beta → warped to Sector 07, passing Earth: +${EARTH_GRANT} CR`,
			tone: "warp",
		});
	}

	if (pos === BLACK_HOLE_INDEX && !inBlackHole) {
		inBlackHole = true;
		blackHoleTurns = 0;
		events.push({
			text: `${player.name} Event Horizon lock — roll doubles or burn ${FUEL_COST} CR thruster fuel`,
			tone: "hazard",
		});
	}

	return { pos, credits, inBlackHole, blackHoleTurns, events };
}

/** Initialize a 2–4 player match: everyone docked at Earth (Sector 00). */
export function createGame(playerCount: PlayerCount): GameState {
	if (playerCount < 2 || playerCount > 4) {
		throw new Error(`Invalid player count: ${playerCount} (expected 2–4)`);
	}
	const players: readonly Player[] = DEFAULT_FLEET.slice(0, playerCount).map((seat, id) => ({
		id,
		name: seat.name,
		hull: seat.hull,
		livery: seat.livery,
		pos: EARTH_INDEX,
		credits: STARTING_CREDITS,
		inBlackHole: false,
		blackHoleTurns: 0,
	}));
	return freezeState({
		players,
		currentPlayerIndex: 0,
		dice: null,
		phase: "await-roll",
		round: 1,
		log: [
			{
				id: 0,
				round: 1,
				text: `Fleet of ${playerCount} deployed to Earth orbital dock — awaiting first roll`,
				tone: "system",
			},
		],
	});
}

/**
 * Roll 2d6 for the active commander and move them.
 *
 * Trapped commanders: doubles frees and moves them from Sector 14; otherwise
 * the trapped-turn counter advances and auto-pays fuel at turn 3.
 * Non-trapped commanders advance `(pos + total) % 28` with Earth/wormhole/
 * Black Hole resolution. Phase must be `await-roll`.
 */
export function rollDiceAndMove(state: GameState, rng: Rng = defaultRng()): GameState {
	if (state.phase !== "await-roll") {
		throw new Error(`rollDiceAndMove requires phase "await-roll", got "${state.phase}"`);
	}
	const player = currentPlayer(state);
	const d1 = rollDie(rng);
	const d2 = rollDie(rng);
	const dice: DicePair = [d1, d2];
	const total = d1 + d2;
	const base = { ...state, dice };

	if (player.inBlackHole) {
		return resolveTrappedTurn(base, player, d1, d2, total);
	}

	const landing = resolveLanding(player, player.pos + total);
	return freezeState({
		...base,
		players: replacePlayer(state.players, player.id, {
			pos: landing.pos,
			credits: landing.credits,
			inBlackHole: landing.inBlackHole,
			blackHoleTurns: landing.blackHoleTurns,
		}),
		phase: "await-end",
		log: appendLog(state, [
			{
				text: `${player.name} rolls ${d1} + ${d2} = ${total} → Sector ${pad(landing.pos)}`,
				tone: "action",
			},
			...landing.events,
		]),
	});
}

function resolveTrappedTurn(
	base: GameState,
	player: Player,
	d1: number,
	d2: number,
	total: number,
): GameState {
	const rolls = `rolls ${d1} + ${d2} = ${total}`;

	if (d1 === d2) {
		const landing = resolveLanding({ ...player, inBlackHole: false }, player.pos + total);
		return freezeState({
			...base,
			players: replacePlayer(base.players, player.id, {
				pos: landing.pos,
				credits: landing.credits,
				inBlackHole: false,
				blackHoleTurns: 0,
			}),
			phase: "await-end",
			log: appendLog(base, [
				{ text: `${player.name} ${rolls} — DOUBLES! Event Horizon released`, tone: "action" },
				...landing.events,
			]),
		});
	}

	const turns = player.blackHoleTurns + 1;
	if (turns >= AUTO_PAY_TURN) {
		// Documented resolution: auto-pay burns min(credits, FUEL_COST); any
		// deficit is waived by mission control so the match never deadlocks.
		const burned = Math.min(player.credits, FUEL_COST);
		const events: { text: string; tone: DispatchTone }[] = [
			{
				text: `${player.name} ${rolls} — no escape. Thrusters auto-ignite: -${burned} CR fuel`,
				tone: "hazard",
			},
		];
		if (burned < FUEL_COST) {
			events.push({
				text: `Reserve shortfall waived by mission control — ${player.name} is freed`,
				tone: "grant",
			});
		}
		return freezeState({
			...base,
			players: replacePlayer(base.players, player.id, {
				credits: player.credits - burned,
				inBlackHole: false,
				blackHoleTurns: 0,
			}),
			phase: "await-end",
			log: appendLog(base, events),
		});
	}

	return freezeState({
		...base,
		players: replacePlayer(base.players, player.id, { blackHoleTurns: turns }),
		phase: "await-end",
		log: appendLog(base, [
			{
				text: `${player.name} ${rolls} — still caught in the Event Horizon (turn ${turns}/${AUTO_PAY_TURN})`,
				tone: "hazard",
			},
		]),
	});
}

/**
 * Burn fuel to escape the Black Hole before rolling. Valid only while the
 * active commander is trapped and the phase is `await-roll`; after paying,
 * the phase stays `await-roll` so the freed commander may roll and move this
 * turn. Returns the state unchanged (plus a hazard log line) when credits
 * fall short of the fuel cost.
 */
export function payFuel(state: GameState): GameState {
	if (state.phase !== "await-roll") {
		throw new Error(`payFuel requires phase "await-roll", got "${state.phase}"`);
	}
	const player = currentPlayer(state);
	if (!player.inBlackHole) {
		throw new Error("payFuel requires a commander trapped in the Black Hole");
	}
	if (player.credits < FUEL_COST) {
		return freezeState({
			...state,
			log: appendLog(state, [
				{
					text: `Thruster fuel reserves insufficient (${player.credits} CR < ${FUEL_COST} CR) — Event Horizon holds`,
					tone: "hazard",
				},
			]),
		});
	}
	return freezeState({
		...state,
		players: replacePlayer(state.players, player.id, {
			credits: player.credits - FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		}),
		log: appendLog(state, [
			{
				text: `${player.name} burns ${FUEL_COST} CR thruster fuel — Event Horizon released, ready to roll`,
				tone: "action",
			},
		]),
	});
}

/**
 * Advance to the next commander. Always rotates — a trapped, unpaid, or
 * mid-phase commander never blocks the turn order (round increments on
 * wrap-around past the last player).
 */
export function endTurn(state: GameState): GameState {
	const count = state.players.length;
	const nextIndex = (state.currentPlayerIndex + 1) % count;
	const wrapped = nextIndex === 0;
	return freezeState({
		...state,
		currentPlayerIndex: nextIndex,
		round: state.round + (wrapped ? 1 : 0),
		phase: "await-roll",
	});
}

function pad(index: number): string {
	return index.toString().padStart(2, "0");
}
