/**
 * Space Monopoly — card effect application (M8 decomposition of ./actions.ts).
 *
 * Pure, side-effect-free resolution of a drawn card's effect on the active
 * commander (docs/4-milestone-twists.md). Movement effects are terminal for the
 * turn: no chained draws, rent, or buy/upgrade prompts. Forward flight paths
 * crossing Earth pay the Mission Grant; backward drifts never do.
 */

import { spaceAt } from "./board";
import { countOutposts } from "./cards";
import type { CardEffect, GameState, Player } from "./types";
import { BLACK_HOLE_INDEX, BOARD_SIZE, EARTH_GRANT } from "./types";

/** Apply a card's effect to a player, returning the mutated copy plus dispatch lines. */
export function applyCardEffect(
	state: GameState,
	actor: Player,
	effect: CardEffect,
): {
	player: Player;
	dispatch: string[];
} {
	const dispatch: string[] = [];
	const player: Player = { ...actor };
	switch (effect.kind) {
		case "collect": {
			player.credits += effect.amount;
			dispatch.push(`${actor.name} collects ${effect.amount} CR from the transmission.`);
			break;
		}
		case "pay": {
			const paid = Math.min(actor.credits, effect.amount);
			player.credits -= paid;
			dispatch.push(
				paid < effect.amount
					? `${actor.name} pays the last ${paid} CR — reserves depleted by the transmission.`
					: `${actor.name} pays ${paid} CR to answer the transmission.`,
			);
			break;
		}
		case "perOutpost": {
			const outposts = countOutposts(state.ownership, actor.id);
			const paid = Math.min(actor.credits, outposts * effect.amount);
			player.credits -= paid;
			dispatch.push(`${actor.name} pays ${effect.amount} CR × ${outposts} Outposts = ${paid} CR.`);
			break;
		}
		case "moveTo":
		case "moveSteps": {
			const steps =
				effect.kind === "moveSteps"
					? effect.steps
					: (effect.index - actor.position + BOARD_SIZE) % BOARD_SIZE;
			const target = (((actor.position + steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
			// Forward wrap crosses Earth → Mission Grant; backward drifts never pay.
			if (steps > 0 && target <= actor.position) {
				player.credits += EARTH_GRANT;
				dispatch.push(`Earth Flyby: +${EARTH_GRANT} CR Mission Grant credited.`);
			}
			player.position = target;
			if (target === BLACK_HOLE_INDEX) {
				player.inBlackHole = true;
				player.blackHoleTurns = 0;
				dispatch.push(
					`Event Horizon lock — ${actor.name} is trapped at Sector ${String(target).padStart(2, "0")}.`,
				);
			} else {
				const space = spaceAt(target);
				dispatch.push(
					`${actor.name} is displaced to ${space.name} (Sector ${String(target).padStart(2, "0")}) — the turn ends there.`,
				);
			}
			break;
		}
		case "trap": {
			player.position = BLACK_HOLE_INDEX;
			player.inBlackHole = true;
			player.blackHoleTurns = 0;
			dispatch.push(
				`Event Horizon lock — ${actor.name} is trapped at Sector ${String(BLACK_HOLE_INDEX).padStart(2, "0")}.`,
			);
			break;
		}
		case "keep": {
			// Handled by the caller (the card leaves the deck and joins the hand).
			break;
		}
	}
	return { player, dispatch };
}
