/**
 * Hostile Takeover modifier & net worth — the "takeover" half of the economy
 * rules. Pure TypeScript: no Svelte, no DOM, no Math.random.
 *
 * All functions are immutable: they return a new GameState (or the unchanged
 * input state reference) and never mutate their input.
 */

import { BOARD_INDEX_MAP } from "./board";
import { buyPrice, isBuyable, outpostCost, starbaseCost } from "./economy";
import { withLog } from "./log";
import { isBlocked } from "./pending";
import type { GalaxySpace, GameState, PropertySpace } from "./types";

/** Hostile Takeover modifier: buy an opponent's un-upgraded planet at 2× base price. */
export const TAKEOVER_MULTIPLIER = 2;

export function takeoverPrice(space: PropertySpace | GalaxySpace): number {
	return buyPrice(space) * TAKEOVER_MULTIPLIER;
}

/**
 * Net worth: credits + the full sunk value of owned spaces (buy price +
 * outpost/starbase upgrade costs). Galaxies count their buy price in full.
 * Bankrupt players are excluded (net worth is only meaningful for the
 * match's active players) and return -1.
 */
export function netWorth(state: GameState, playerId: number): number {
	const player = state.players[playerId];
	if (!player || player.bankrupt) return -1;
	let worth = player.credits;
	for (const key of Object.keys(state.ownership)) {
		const ownership = state.ownership[Number(key)];
		if (ownership.ownerId !== playerId) continue;
		const space = BOARD_INDEX_MAP.get(Number(key));
		if (!space || !isBuyable(space)) continue;
		worth += buyPrice(space);
		if (space.type === "property") {
			worth += ownership.outposts * outpostCost(space);
			if (ownership.starbase) worth += starbaseCost(space);
		}
	}
	return worth;
}

/**
 * Hostile Takeover (optional modifier). Transfer a property owned by an
 * opponent to `playerId` when the taker can afford 2× base price and the
 * property is un-upgraded (no outposts, no starbase). Galaxy spaces are
 * never takeover-able. No-op otherwise; the previous owner is paid in full.
 */
export function takeoverProperty(
	state: GameState,
	index: number,
	playerId: number = state.currentPlayerIndex,
): GameState {
	if (isBlocked(state)) return state;
	if (state.winnerIndex !== null || !state.modifiers.hostileTakeover) return state;
	const space = BOARD_INDEX_MAP.get(index);
	if (space?.type !== "property") return state;
	const ownership = state.ownership[index];
	if (!ownership || ownership.ownerId === playerId) return state;
	if (ownership.outposts > 0 || ownership.starbase) return state;
	const taker = state.players[playerId];
	const owner = state.players[ownership.ownerId];
	if (!taker || !owner || taker.bankrupt || owner.bankrupt) return state;
	const price = takeoverPrice(space);
	if (taker.credits < price) return state;

	const nextOwnership: GameState["ownership"] = {
		...state.ownership,
		[index]: { ownerId: playerId, outposts: 0, starbase: false },
	};
	const nextPlayers = state.players.map((p) => {
		if (p.id === playerId) return { ...p, credits: p.credits - price };
		if (p.id === owner.id) return { ...p, credits: p.credits + price };
		return { ...p };
	});
	return withLog(
		{ ...state, ownership: nextOwnership, players: nextPlayers },
		`${taker.name} took over ${space.name} from ${owner.name} for ${price} CR`,
	);
}
