import { getSpace } from "$lib/engine/board";
import { CARDS } from "$lib/engine/cards";
import type { GameEvent } from "$lib/engine/events";
import { isDoubles } from "$lib/engine/game";
import type { CardEffect, Player } from "$lib/engine/types";
import { FUEL_COST } from "$lib/engine/types";

/**
 * Activity-log formatting — pure string helpers shared by the reactive store
 * and (for bounded history) the persistence envelope. Kept out of the store
 * module so `game.svelte.ts` stays lean against the LOC ratchet.
 */

/** Keeps the activity log (and the persisted copy) bounded. */
export const LOG_LIMIT = 100;

/** Log lines for a roll: the dice, the grant, the warp, and the Black Hole. */
export function describeRoll(
	before: Player,
	after: Player,
	dice: readonly [number, number],
	grant: number,
	warped: boolean,
): string[] {
	const lines = [`${before.name} rolls ${dice[0]} + ${dice[1]} = ${dice[0] + dice[1]}`];
	if (grant > 0) lines.push(`Mission Grant +${grant} CR — Earth passage`);
	if (warped) lines.push(`Warped to ${getSpace(after.position).name}`);
	if (after.inBlackHole) {
		lines.push(`Caught in the Event Horizon — roll doubles or burn ${FUEL_COST} CR fuel`);
	} else if (before.inBlackHole) {
		lines.push(
			isDoubles(dice)
				? "Doubles! Escaped the Black Hole"
				: `Fuel auto-burned (−${FUEL_COST} CR) — flung free`,
		);
	} else if (after.blackHoleTurns > 0) {
		lines.push(`Gravity holds — trapped turn ${after.blackHoleTurns}/3`);
	}
	return lines;
}

/** Maps an economy event to a human-readable activity-log line (null = silent). */
export function describeEvent(event: GameEvent, nameOf: (id: number) => string): string | null {
	switch (event.kind) {
		case "bought":
			return `${nameOf(event.playerId)} claims ${getSpace(event.spaceIndex).name} for ${event.price} CR`;
		case "passed":
			return `${nameOf(event.playerId)} passes on ${getSpace(event.spaceIndex).name}`;
		case "rent-paid":
			return `${nameOf(event.playerId)} landed on ${getSpace(event.spaceIndex).name}, paid ${event.amount} CR to ${nameOf(event.ownerId)}`;
		case "rent-debt":
			return `${nameOf(event.playerId)} owes ${event.amount} CR rent on ${getSpace(event.spaceIndex).name} to ${nameOf(event.ownerId)}`;
		case "debt-settled":
			return event.creditorId === null
				? `${nameOf(event.playerId)} settles ${event.amount} CR with the bank`
				: `${nameOf(event.playerId)} pays ${event.amount} CR to ${nameOf(event.creditorId)}`;
		case "upgrade-built":
			return `${nameOf(event.playerId)} builds ${event.level === "starbase" ? "a Starbase" : "an Outpost"} on ${getSpace(event.spaceIndex).name} (−${event.cost} CR)`;
		case "upgrade-sold":
			return `${nameOf(event.playerId)} sells an upgrade on ${getSpace(event.spaceIndex).name} (+${event.refund} CR)`;
		case "mortgaged":
			return `${nameOf(event.playerId)} mortgages ${getSpace(event.spaceIndex).name} (+${event.value} CR)`;
		case "bankrupt":
			return `${nameOf(event.playerId)} is bankrupt — ${event.credits} CR to ${event.creditorId === null ? "the bank" : nameOf(event.creditorId)}, worlds released`;
		case "card-drawn": {
			// Only keepable cards log at draw time; the reveal dialog carries the rest.
			const def = CARDS[event.cardId];
			return def?.effect.kind === "keep"
				? `${nameOf(event.playerId)} pockets ${def.title} — a free Black Hole exit`
				: null;
		}
		case "card-effect": {
			const def = CARDS[event.cardId];
			const title = def?.title ?? event.cardId;
			return `${nameOf(event.playerId)} draws ${title}${describeCardEffect(def?.effect, event.amount)}`;
		}
		case "thruster-used":
			return `Escape Thrusters burn — ${getSpace(event.spaceIndex).name} lets ${nameOf(event.playerId)}'s ship pass`;
		case "takeover":
			return `${nameOf(event.playerId)} seizes ${getSpace(event.spaceIndex).name} from ${nameOf(event.ownerId)} for ${event.price} CR`;
		case "round-limit":
			return `Round ${event.round} ends — the Turn Limit closes the match`;
		case "victory":
			return `${nameOf(event.winnerId)} wins the sector!`;
		case "auction-opened":
			// The list price rides on the event — never re-derive it from minBid
			// (the opening bid is floored at AUCTION_MIN_INCREMENT, so minBid*10
			// misreports sub-100 CR worlds: Mercury/Venus would log "list 100").
			return `Orbital Auction — ${getSpace(event.spaceIndex).name} (list ${event.listPrice} CR) opens at ${event.minBid} CR`;
		case "auction-cancelled":
			return `No rival can cover the opening bid — ${getSpace(event.spaceIndex).name} stays unclaimed`;
		case "auction-bid":
			return `${nameOf(event.playerId)} bids ${event.amount} CR on ${getSpace(event.spaceIndex).name}`;
		case "auction-dropped":
			return `${nameOf(event.playerId)} drops out of the auction`;
		case "auction-won":
			return `${nameOf(event.playerId)} wins ${getSpace(event.spaceIndex).name} at auction for ${event.amount} CR`;
		case "auction-closed-unowned":
			return `Auction closed without a bid — ${getSpace(event.spaceIndex).name} stays unclaimed`;
		case "trade-proposed":
			return `${nameOf(event.proposerId)} opens a trade offer to ${nameOf(event.recipientId)}`;
		case "trade-executed":
			return `Trade sealed — ${nameOf(event.proposerId)} ⇄ ${nameOf(event.recipientId)}: ${describeTradeSwap(event)}`;
		case "trade-declined":
			return `${nameOf(event.recipientId)} declines the trade offer`;
		case "trade-withdrawn":
			return `${nameOf(event.proposerId)} withdraws the trade offer`;
	}
}

/**
 * Compact swap summary for the trade-executed log line: credits each way,
 * worlds by name, and thruster counts — engine-derived, never hard-coded.
 */
function describeTradeSwap(event: Extract<GameEvent, { kind: "trade-executed" }>): string {
	const parts: string[] = [];
	if (event.creditsA > 0) parts.push(`${event.creditsA} CR`);
	if (event.creditsB > 0) parts.push(`${event.creditsB} CR back`);
	const worlds = [...event.spacesA, ...event.spacesB].map((index) => getSpace(index).name);
	if (worlds.length > 0) parts.push(worlds.join(" & "));
	if (event.thrusters > 0)
		parts.push(`×${event.thrusters} Escape Thruster${event.thrusters === 1 ? "" : "s"}`);
	return parts.length > 0 ? parts.join(" + ") : "the terms stand as agreed";
}

/** Effect suffix for a card-effect log line (credits moved, or the maneuver). */
export function describeCardEffect(effect: CardEffect | undefined, amount: number): string {
	switch (effect?.kind) {
		case "credit":
			return amount >= 0 ? ` (+${amount} CR)` : ` (−${-amount} CR)`;
		case "pay-per-tier":
			return amount === 0 ? " (no tiers to burn)" : ` (−${-amount} CR in flare damage)`;
		case "tithe":
			return ` (+${amount} CR tithed from rivals)`;
		case "move-to":
			return ` — flung to ${getSpace(effect.index).name}`;
		case "move-by":
			return effect.steps >= 0
				? ` — advances ${effect.steps} spaces`
				: ` — drifts back ${-effect.steps} spaces`;
		case "none":
			return " — the cosmos holds still";
		case "keep":
			return " — kept for the Black Hole";
		default:
			return "";
	}
}
