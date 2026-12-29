import { cardById, creditEffectAmount, creditEffectBasis } from "./cards";
import { land } from "./landing";
import { diceTotal, moveBy, moveTo, resolveLanding } from "./movement";
import { BLACK_HOLE_INDEX } from "./rules";
import { awaitingEnd, debtState } from "./state";
import type { CardEffect, CardId, GameState, Player, RandomSource } from "./types";
import { assertGameState } from "./validation";

type MovementEffect = Extract<CardEffect, { kind: "move" | "move-to" | "trap" }>;

function applyMovement(state: GameState, effect: MovementEffect, random: RandomSource): GameState {
	if (state.phase.status !== "card") throw new Error("No card is being resolved");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	let moved: Player;
	switch (effect.kind) {
		case "move":
			moved = moveBy(player, effect.distance);
			break;
		case "move-to":
			moved = moveTo(player, effect.position);
			break;
		case "trap":
			moved = moveTo(player, BLACK_HOLE_INDEX);
			break;
		default: {
			const _exhaustive: never = effect;
			throw new RangeError(`Unknown movement effect: ${String(_exhaustive)}`);
		}
	}
	return land(
		{ ...state, phase: { status: "awaiting-roll" } },
		resolveLanding(moved),
		state.phase.dice,
		{
			random,
			drawCards: false,
		},
	);
}

export function resolveCard(
	state: GameState,
	keep = false,
	random: RandomSource = () => 0,
): GameState {
	assertGameState(state);
	if (state.phase.status !== "card") throw new Error("No card is being drawn");
	const phase = state.phase;
	const definition = cardById(phase.cardId);
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	if (keep) {
		if (!definition.keepable) throw new Error("This card cannot be kept");
		const deck = state.decks[definition.kind];
		if (!deck.discard.includes(phase.cardId))
			throw new Error("Drawn card is not in the discard pile");
		return awaitingEnd(
			{
				...state,
				players: state.players.map((candidate) =>
					candidate.id === player.id
						? { ...candidate, heldCards: [...candidate.heldCards, phase.cardId] }
						: candidate,
				),
				decks: {
					...state.decks,
					[definition.kind]: {
						...deck,
						discard: deck.discard.filter((card) => card !== phase.cardId),
					},
				},
			},
			phase.dice,
		);
	}
	if (definition.effect.kind === "escape") return awaitingEnd(state, phase.dice);
	if (
		definition.effect.kind === "credits" ||
		definition.effect.kind === "per-outpost" ||
		definition.effect.kind === "per-galaxy"
	) {
		const amount = creditEffectAmount(state, definition.effect, player.id);
		if (amount < 0 && player.credits < Math.abs(amount)) {
			const basis = creditEffectBasis(state, definition.effect, player.id);
			const sourceAssets = state.assets.map((asset) => ({ ...asset }));
			return debtState(state, phase.dice, phase.spaceIndex, Math.abs(amount), null, {
				kind: "card",
				cardId: phase.cardId,
				drawId: phase.drawId,
				fee: amount,
				basis,
				sourceAssets,
				originalFee: amount,
				originalSourceAssets: sourceAssets,
			});
		}
		return awaitingEnd(
			{
				...state,
				players: state.players.map((candidate) =>
					candidate.id === player.id
						? { ...candidate, credits: candidate.credits + amount }
						: candidate,
				),
			},
			phase.dice,
		);
	}
	return applyMovement(state, definition.effect, random);
}

export function useEscapeThrusters(
	state: GameState,
	random: RandomSource = () => 0,
	preferredCard?: CardId,
): GameState {
	assertGameState(state);
	if (state.phase.status !== "black-hole-payment") {
		throw new Error("Escape Thrusters can only be used during a trapped roll");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player?.heldCards.includes("escape-thrusters")) {
		throw new Error("Escape Thrusters are not held");
	}
	const deck = state.decks["subspace-transmission"];
	if (deck.discard.includes("escape-thrusters"))
		throw new Error("Card is already in the discard pile");
	const escaped = {
		...player,
		inBlackHole: false,
		blackHoleTurns: 0,
		heldCards: player.heldCards.filter((card) => card !== "escape-thrusters"),
	};
	const next: GameState = {
		...state,
		phase: { status: "awaiting-roll" },
		players: state.players.map((candidate) => (candidate.id === player.id ? escaped : candidate)),
		decks: {
			...state.decks,
			"subspace-transmission": {
				...deck,
				discard: [...deck.discard, "escape-thrusters"],
			},
		},
	};
	return land(
		next,
		resolveLanding(moveBy(escaped, diceTotal(state.phase.dice))),
		state.phase.dice,
		{
			random,
			preferredCard,
		},
	);
}
