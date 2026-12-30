/**
 * Space Monopoly — engine core state (docs/2-milestone-poc.md §3).
 *
 * Zero Svelte/DOM/timers: fleet roster, dice, match initialization, and the immutable
 * log/clone helpers shared by the movement and decision-action modules.
 */

import { SPACES } from "./board";
import { createDecks, shuffle } from "./cards";
import { isPurchasable } from "./economy";
import { mulberry32 } from "./rng";
import type {
	DiceRoll,
	GameState,
	HullId,
	Player,
	PlayerCount,
	Rng,
	RosterSeat,
	SpeedModifiers,
} from "./types";
import { EARTH_INDEX, STARTING_CREDITS } from "./types";

/** Fixed M1 fleet roster: hull class, callsign, livery. Default seed for the Setup
 * screen's fleet seat cards; Milestone 3 lets commanders override name/hull/livery. */
export const FLEET_SEATS: readonly {
	readonly hull: HullId;
	readonly name: string;
	readonly livery: string;
}[] = [
	{ hull: "vanguard", name: "VANGUARD-1", livery: "#4be1ff" },
	{ hull: "cassini", name: "CASSINI-2", livery: "#ffb84d" },
	{ hull: "helios", name: "HELIOS-3", livery: "#4fe3a5" },
	{ hull: "aegis", name: "AEGIS-4", livery: "#c59bff" },
];

const LOG_LIMIT = 40;

/** Default deck-shuffle seed when no rng is injected (deterministic unseeded matches). */
const DEFAULT_DECK_SEED = 0xc05c5;

export const NO_MODIFIERS: SpeedModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

/** Roll 2d6 from the injected rng (two draws per roll, in die order). */
export function rollDice(rng: Rng): DiceRoll {
	const first = 1 + Math.floor(rng() * 6);
	const second = 1 + Math.floor(rng() * 6);
	return {
		dice: [first, second] as const,
		total: first + second,
		doubles: first === second,
	};
}

/** Initialize 2–4 commanders at Earth (Space 0) with the canonical starting reserve.
 * Optional roster (custom callsigns/hull/liveries), Fast-Pace Modifiers, and an rng for
 * the deck shuffle + Quick Start deal — the rng is a *separate* stream from the dice
 * stream so E2E dice seeds stay stable (docs/4-milestone-twists.md). */
export function createGame(
	playerCount: PlayerCount,
	roster?: readonly RosterSeat[],
	modifiers: SpeedModifiers = NO_MODIFIERS,
	rng: Rng = mulberry32(DEFAULT_DECK_SEED),
): GameState {
	const players: Player[] = [];
	for (let id = 0; id < playerCount; id += 1) {
		const seat = roster?.[id] ?? FLEET_SEATS[id];
		if (!seat) {
			throw new Error(`No fleet seat configured for player ${id}`);
		}
		players.push({
			id,
			name: seat.name,
			hull: seat.hull,
			livery: seat.livery,
			position: EARTH_INDEX,
			credits: STARTING_CREDITS,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			hand: [],
		});
	}
	const decks = createDecks(rng);
	let ownership: GameState["ownership"] = {};
	const opening: string[] = [
		"Mission start — all ships docked at Earth (Sector 00). Mission Grant: +200 CR on flyby.",
	];

	// Quick Start: deal 2 random unowned purchasable sectors to every commander.
	if (modifiers.quickStart) {
		const candidates = shuffle(
			SPACES.filter((space) => isPurchasable(space)).map((space) => space.index),
			rng,
		);
		for (const player of players) {
			for (let deal = 0; deal < 2; deal += 1) {
				const index = candidates.pop();
				if (index === undefined) {
					throw new Error("Quick Start ran out of unowned sectors");
				}
				ownership = {
					...ownership,
					[index]: { ownerId: player.id, outposts: 0, mortgaged: false },
				};
			}
		}
		opening.push(`Quick Start protocol — every commander received 2 unclaimed sectors at launch.`);
	}

	const activeModifiers = Object.entries(modifiers)
		.filter(([, enabled]) => enabled)
		.map(([key]) => key);
	if (activeModifiers.length > 0) {
		opening.push(`Fast-Pace Modifiers online: ${activeModifiers.join(" · ").toUpperCase()}.`);
	}

	return {
		players,
		currentPlayerIndex: 0,
		phase: "awaiting-roll",
		round: 1,
		log: opening,
		ownership,
		prompt: null,
		winnerId: null,
		decks,
		modifiers,
		auction: null,
		trade: null,
	};
}

/** Append dispatch-log lines, keeping the tail within the scroll buffer. */
export function withLog(state: GameState, lines: readonly string[]): GameState {
	const log = [...state.log, ...lines];
	return { ...state, log: log.slice(-LOG_LIMIT) };
}

export function clonePlayer(player: Player): Player {
	return { ...player };
}
