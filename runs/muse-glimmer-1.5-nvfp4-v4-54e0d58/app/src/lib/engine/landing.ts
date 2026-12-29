import { getSpace } from "./board";
import { drawCardForPlayer } from "./card-effects";
import { calculateRent, nextUpgrade } from "./economy";
import { appendLog, playerById, withPlayer } from "./helpers";
import type { GameState } from "./types";

/**
 * Resolve the final (post-warp) landing. `drawCards` is true only for the
 * roll path: dismissCard re-resolves with drawCards=false so a card that
 * moved the player onto another card space never draws recursively.
 * Hostile Takeover is checked before rent: a takeover offer replaces rent,
 * and passing it means no rent either.
 */
export function resolveLanding(
	state: GameState,
	deckRng: () => number = Math.random,
	drawCards = true,
): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new Error("No current player");
	// Still trapped: no landing resolution.
	if (player.inBlackHole) return state;
	const space = getSpace(player.position);
	if (space.kind === "corner") return state;
	if (space.kind === "card") {
		if (!drawCards) return state;
		return drawCardForPlayer(state, player.id, space.cardKind, deckRng);
	}

	const ownership = state.ownership[space.index];
	if (!ownership) {
		return {
			...state,
			pendingAction: { type: "buy", playerId: player.id, index: space.index },
		};
	}
	if (ownership.ownerId === player.id) {
		if (space.kind !== "property" || ownership.mortgaged) return state;
		if (nextUpgrade(state, space, ownership) === null) return state;
		return {
			...state,
			pendingAction: { type: "upgrade", playerId: player.id, index: space.index },
		};
	}
	if (
		state.modifiers.hostileTakeover &&
		space.kind === "property" &&
		!ownership.mortgaged &&
		ownership.outposts === 0 &&
		!ownership.starbase
	) {
		return {
			...state,
			pendingAction: {
				type: "takeover",
				playerId: player.id,
				creditorId: ownership.ownerId,
				index: space.index,
				amount: space.price * 2,
			},
		};
	}
	const rent = calculateRent(state, space.index);
	if (rent <= 0) return state;
	if (player.credits >= rent) {
		const owner = playerById(state, ownership.ownerId);
		let next = withPlayer(state, { ...player, credits: player.credits - rent });
		next = withPlayer(next, { ...owner, credits: owner.credits + rent });
		return appendLog(
			next,
			player.id,
			"rent",
			`${player.name} landed on ${space.name}, paid ${rent} CR to ${owner.name}`,
		);
	}
	return {
		...state,
		pendingAction: {
			type: "liquidation",
			playerId: player.id,
			creditorId: ownership.ownerId,
			amount: rent,
			index: space.index,
		},
	};
}
