import { activeActorId } from "./actor";
import { applyAiAction, chooseAiAction } from "./ai";
import { createGame } from "./game";
import { mergeModifiers } from "./modifiers";
import { createSeededRng } from "./rng";
import {
	proposeSimulationTrade,
	SIMULATION_TRANSITION_LIMIT,
	type SimulationOptions,
	type SimulationResult,
	stepStandardBot,
} from "./simulation";
import type { AiProfile, GameState, SeatController } from "./types";

export interface AiSimulationSeat {
	controller?: SeatController;
	aiProfile?: AiProfile | null;
	name?: string;
}

export interface AiSimulationResult extends SimulationResult {
	seats: readonly { controller: SeatController; aiProfile: AiProfile | null }[];
	aiSeats: number;
	humanSeats: number;
	actionsByProfile: Record<AiProfile, number>;
}

/**
 * Deterministic headless match for mixed Human-vs-AI and All-AI lineups.
 * AI seats use chooseAiAction/applyAiAction with their profile; Human seats use
 * the shared baseline stepStandardBot policy (so mixed matches always finish).
 */
export function simulateAiMatch(
	seed: number,
	seats: readonly AiSimulationSeat[],
	onState?: (state: GameState) => void,
	options: SimulationOptions = {},
): AiSimulationResult {
	const playerCount = seats.length;
	if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 4) {
		throw new RangeError(`AI simulation requires 2–4 seats, received ${playerCount}`);
	}
	const rng = createSeededRng(seed);
	const modifiers = mergeModifiers(options.modifiers);
	let state = createGame(playerCount as 2 | 3 | 4, { players: seats, rng, modifiers });
	const seatSummary = state.players.map((player) => ({
		controller: player.controller,
		aiProfile: player.aiProfile,
	}));
	const actionsByProfile: Record<AiProfile, number> = { conservative: 0, aggressive: 0 };
	let turns = 0;
	let transitions = 0;
	let trades = 0;
	let auctions = 0;

	onState?.(state);
	while (state.phase !== "game-over") {
		if (transitions >= SIMULATION_TRANSITION_LIMIT) {
			throw new Error(
				`AI simulation exceeded ${SIMULATION_TRANSITION_LIMIT} transitions (seed ${seed}, ${playerCount}p, round ${state.round}, phase ${state.phase})`,
			);
		}
		const previous = state;
		const actor = state.players[activeActorId(state)];
		const proposed = proposeSimulationTrade(state);
		let next: GameState;
		if (proposed) {
			next = proposed;
		} else if (actor?.controller === "ai") {
			const profile = actor.aiProfile ?? "conservative";
			const action = chooseAiAction(state, rng);
			next = applyAiAction(state, action, rng);
			actionsByProfile[profile] += 1;
		} else {
			next = stepStandardBot(state, rng);
		}
		if (next === state) {
			throw new Error(
				`AI simulation made no progress (seed ${seed}, ${playerCount}p, round ${state.round}, phase ${state.phase})`,
			);
		}
		const eliminated =
			next.players.filter((player) => player.bankrupt).length >
			previous.players.filter((player) => player.bankrupt).length;
		if (previous.phase === "awaiting-end-turn" || eliminated) turns += 1;
		if (next.lastEvent && next.lastEvent !== previous.lastEvent) {
			if (next.lastEvent.type === "trade") trades += 1;
			if (next.lastEvent.type === "auction-win") auctions += 1;
		}
		state = next;
		transitions += 1;
		onState?.(state);
	}

	const aiSeats = seatSummary.filter((seat) => seat.controller === "ai").length;
	return {
		seed,
		playerCount: playerCount as 2 | 3 | 4,
		winnerId: state.winnerId,
		victoryReason: state.victoryReason,
		finalCredits: state.players.map((player) => player.credits),
		rounds: state.round,
		turns,
		transitions,
		trades,
		auctions,
		seats: seatSummary,
		aiSeats,
		humanSeats: playerCount - aiSeats,
		actionsByProfile,
	};
}
