import { SPACES } from "./board";
import {
	BLACK_HOLE_INDEX,
	CARD_DECKS,
	type CardDefinition,
	cardById,
	type DeckId,
	type DeckState,
	ESCAPE_THRUSTERS_ID,
} from "./cards-data";
import type { GameState, Player } from "./types";
import { BOARD_SIZE } from "./types";

export * from "./cards-data";

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		const a = out[i];
		const b = out[j];
		if (a !== undefined && b !== undefined) out[i] = b;
		if (a !== undefined && b !== undefined) out[j] = a;
	}
	return out;
}

export function createDeckState(deck: DeckId, rng: () => number = Math.random): DeckState {
	return {
		draw: shuffle(
			CARD_DECKS[deck].map((c) => c.id),
			rng,
		),
		discard: [],
	};
}

export function createDecks(rng: () => number = Math.random): Record<DeckId, DeckState> {
	return {
		anomaly: createDeckState("anomaly", rng),
		transmission: createDeckState("transmission", rng),
	};
}

/**
 * Land on the Black Hole: trap the player (turns reset to 0) unless they
 * hold Escape Thrusters, which are consumed instead and free the ship.
 * Shared by dice movement (`movePlayer`) and card moves (`drawCard`).
 */
export function landOnBlackHole(player: Player): Player {
	if (player.heldCards.includes(ESCAPE_THRUSTERS_ID)) {
		return {
			...player,
			position: BLACK_HOLE_INDEX,
			inBlackHole: false,
			blackHoleTurns: 0,
			heldCards: player.heldCards.filter((id) => id !== ESCAPE_THRUSTERS_ID),
		};
	}
	return { ...player, position: BLACK_HOLE_INDEX, inBlackHole: true, blackHoleTurns: 0 };
}

/** Total development tiers across the player's unmortgaged properties. */
function totalOutpostTiers(state: GameState, playerId: number): number {
	let total = 0;
	for (const [index, prop] of Object.entries(state.properties)) {
		if (
			prop.ownerId === playerId &&
			!prop.mortgaged &&
			SPACES[Number(index)]?.kind === "property"
		) {
			total += prop.tier;
		}
	}
	return total;
}

/**
 * Draw the top card of `deck`, apply its effect exactly once, and record
 * it in the discard pile (keepable cards go to `heldCards` instead and
 * never enter the discard pile, so they can never be redrawn while held).
 * When the draw pile is empty the discard pile is reshuffled first; if
 * both piles are empty (only reachable when the single keepable is held
 * and tests hand-craft the state), a fresh shuffled pile is built from
 * every card except currently held keepables, so a draw never returns
 * undefined. Money effects clamp at 0 credits. Card moves set position
 * only: no Earth payout, no wormhole warp, no chain, no landing offer.
 */
export function drawCard(
	state: GameState,
	playerId: number,
	deck: DeckId,
	rng: () => number = Math.random,
): { state: GameState; card: CardDefinition } {
	const player = state.players[playerId];
	if (!player) throw new RangeError(`unknown player ${playerId}`);
	let pile: DeckState = state.decks[deck];
	if (pile.draw.length === 0 && pile.discard.length === 0) {
		const held = new Set(player.heldCards);
		pile = {
			draw: shuffle(
				CARD_DECKS[deck].filter((c) => !held.has(c.id)).map((c) => c.id),
				rng,
			),
			discard: [],
		};
	} else if (pile.draw.length === 0) {
		pile = { draw: shuffle(pile.discard, rng), discard: [] };
	}
	const id = pile.draw[pile.draw.length - 1];
	if (id === undefined) throw new RangeError(`deck ${deck} is empty`);
	const draw = pile.draw.slice(0, -1);
	const card = cardById(id);

	let nextPlayer: Player = { ...player };
	let discard = pile.discard;
	switch (card.effect.kind) {
		case "keepable": {
			if (!nextPlayer.heldCards.includes(id)) nextPlayer.heldCards = [...nextPlayer.heldCards, id];
			break;
		}
		case "collect":
			nextPlayer.credits = nextPlayer.credits + card.effect.amount;
			discard = [...discard, id];
			break;
		case "pay":
			nextPlayer.credits = Math.max(0, nextPlayer.credits - card.effect.amount);
			discard = [...discard, id];
			break;
		case "payPerOutpost": {
			const owed = totalOutpostTiers(state, playerId) * card.effect.amountPer;
			nextPlayer.credits = Math.max(0, nextPlayer.credits - owed);
			discard = [...discard, id];
			break;
		}
		case "moveTo":
		case "moveForward": {
			const target =
				card.effect.kind === "moveTo"
					? card.effect.spaceIndex
					: (player.position + card.effect.spaces) % BOARD_SIZE;
			nextPlayer =
				target === BLACK_HOLE_INDEX
					? landOnBlackHole(nextPlayer)
					: { ...nextPlayer, position: target, inBlackHole: false, blackHoleTurns: 0 };
			discard = [...discard, id];
			break;
		}
	}

	const players = state.players.map((p) => (p.id === playerId ? nextPlayer : { ...p }));
	return {
		state: { ...state, players, decks: { ...state.decks, [deck]: { draw, discard } } },
		card,
	};
}
