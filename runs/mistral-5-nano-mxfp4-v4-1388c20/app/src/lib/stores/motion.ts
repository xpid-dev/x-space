import { cardById } from "$lib/engine/cards";
import {
	diceTotal,
	type MovementTrace,
	traceLanding,
	traceMoveBy,
	traceMoveTo as traceMoveToEngine,
} from "$lib/engine/movement";
import { BLACK_HOLE_INDEX, EARTH_GRANT, EARTH_INDEX } from "$lib/engine/rules";
import type { GameState, Player } from "$lib/engine/types";
import type { ControllerTransition } from "./transition";

export type MovementEvent =
	| { readonly type: "step"; readonly playerId: number; readonly from: number; readonly to: number }
	| {
			readonly type: "wormhole";
			readonly playerId: number;
			readonly from: number;
			readonly to: number;
	  }
	| { readonly type: "black-hole"; readonly playerId: number; readonly space: number }
	| {
			readonly type: "earth";
			readonly playerId: number;
			readonly space: number;
			readonly amount: number;
	  };

export interface MovementPlan {
	readonly playerId: number;
	readonly destination: number;
	readonly events: readonly MovementEvent[];
}

function earthEvent(playerId: number, amount = EARTH_GRANT): MovementEvent {
	return { type: "earth", playerId, space: EARTH_INDEX, amount };
}

function applyTrace(player: Player, trace: MovementTrace, events: MovementEvent[]): Player {
	let stepGrants = 0;
	for (const step of trace.steps) {
		events.push({ type: "step", playerId: player.id, from: step.from, to: step.to });
		if (step.earthGrant > 0) {
			stepGrants += step.earthGrant;
			events.push(earthEvent(player.id, step.earthGrant));
		}
	}
	if (trace.earthGrant > stepGrants)
		events.push(earthEvent(player.id, trace.earthGrant - stepGrants));
	return trace.player;
}

function traceSteps(player: Player, distance: number, events: MovementEvent[]): Player {
	return applyTrace(player, traceMoveBy(player, distance), events);
}

function traceMoveTo(player: Player, target: number, events: MovementEvent[]): Player {
	return applyTrace(player, traceMoveToEngine(player, target), events);
}

function finishMovement(
	player: Player,
	events: MovementEvent[],
): { player: Player; wormhole: boolean } {
	const landing = traceLanding(player);
	if (landing.wormhole) {
		events.push({ type: "wormhole", playerId: player.id, ...landing.wormhole });
	}
	if (landing.earthGrant > 0) events.push(earthEvent(player.id, landing.earthGrant));
	return { player: landing.player, wormhole: landing.wormhole !== null };
}

function diceForTransition(transition: ControllerTransition): readonly number[] | null {
	const { previous, next, action } = transition;
	if (!previous) return null;
	if (action === "card" && previous.phase.status === "card") return previous.phase.dice;
	if (action === "fuel" || action === "thrusters") {
		return previous.phase.status === "black-hole-payment" ? previous.phase.dice : null;
	}
	if (action !== "roll") return null;
	if ("dice" in next.phase) return next.phase.dice;
	return null;
}

function movementForPlayer(
	previous: GameState,
	next: GameState,
	transition: ControllerTransition,
): MovementPlan | null {
	const player = previous.players[previous.currentPlayerIndex];
	const nextPlayer = next.players.find((candidate) => candidate.id === player?.id);
	if (!player || !nextPlayer) return null;
	const dice = diceForTransition(transition);
	if (!dice) return null;
	const events: MovementEvent[] = [];
	let moved: Player;
	if (transition.action === "card" && previous.phase.status === "card") {
		const effect = cardById(previous.phase.cardId).effect;
		if (effect.kind === "move") moved = traceSteps(player, effect.distance, events);
		else if (effect.kind === "move-to") moved = traceMoveTo(player, effect.position, events);
		else if (effect.kind === "trap") moved = traceMoveTo(player, BLACK_HOLE_INDEX, events);
		else return null;
	} else {
		if (player.inBlackHole && nextPlayer.inBlackHole && nextPlayer.position === player.position) {
			return null;
		}
		moved = traceSteps(player, diceTotal(dice), events);
	}
	const finished = finishMovement(moved, events);
	if (finished.player.position !== nextPlayer.position) return null;
	if (finished.player.position === BLACK_HOLE_INDEX && !player.inBlackHole) {
		events.push({ type: "black-hole", playerId: player.id, space: BLACK_HOLE_INDEX });
	}
	return { playerId: player.id, destination: finished.player.position, events };
}

export function createMovementPlan(transition: ControllerTransition): MovementPlan | null {
	const { previous, next } = transition;
	if (!previous) return null;
	return movementForPlayer(previous, next, transition);
}
