import { getSpaceName } from "$lib/engine/game";
import type { GameEvent, GameState } from "$lib/engine/types";
import type { LogLine } from "./logTypes";

function playerName(state: GameState, playerId: number): string {
	return state.players.find((player) => player.id === playerId)?.name ?? `P${playerId + 1}`;
}

function targetName(index: number): string {
	try {
		return getSpaceName(index);
	} catch {
		return `Sector ${index}`;
	}
}

export function describeEconomyEvent(state: GameState, event: GameEvent | null): LogLine[] {
	if (!event) return [];
	switch (event.type) {
		case "buy":
			return [
				{
					text: `${playerName(state, event.playerId)} claimed ${targetName(event.spaceIndex)} for ${event.price} CR.`,
					tone: "buy",
				},
			];
		case "pass":
			return [
				{
					text: `${playerName(state, event.playerId)} passed on ${targetName(event.spaceIndex)}.`,
					tone: "move",
				},
			];
		case "rent": {
			const bonus = event.systemBonus ? " (System Bonus)" : "";
			const galaxy = event.galaxyCount ? ` [${event.galaxyCount} galaxies]` : "";
			return [
				{
					text: `${playerName(state, event.payerId)} landed on ${targetName(event.spaceIndex)} — paid ${event.amount} CR rent to ${playerName(state, event.ownerId)}${bonus}${galaxy}.`,
					tone: "rent",
				},
			];
		}
		case "debt": {
			const creditor =
				event.creditorId !== null ? ` to ${playerName(state, event.creditorId)}` : " to the bank";
			return [
				{
					text: `${playerName(state, event.playerId)} cannot cover ${event.amount} CR${creditor} — liquidation required.`,
					tone: "debt",
				},
			];
		}
		case "upgrade": {
			const tier = event.level === 4 ? "a Starbase" : `Outpost ${event.level}`;
			return [
				{
					text: `${playerName(state, event.playerId)} built ${tier} on ${targetName(event.spaceIndex)} for ${event.cost} CR.`,
					tone: "upgrade",
				},
			];
		}
		case "sell-upgrade": {
			const tier = event.soldLevel === 4 ? "a Starbase" : "an Outpost";
			return [
				{
					text: `${playerName(state, event.playerId)} sold ${tier} on ${targetName(event.spaceIndex)} for +${event.amount} CR.`,
					tone: "credit",
				},
			];
		}
		case "mortgage":
			return [
				{
					text: `${playerName(state, event.playerId)} mortgaged ${targetName(event.spaceIndex)} for +${event.amount} CR.`,
					tone: "credit",
				},
			];
		case "debt-settled": {
			const creditor =
				event.creditorId !== null ? ` to ${playerName(state, event.creditorId)}` : "";
			return [
				{
					text: `${playerName(state, event.playerId)} cleared ${event.amount} CR debt${creditor}.`,
					tone: "credit",
				},
			];
		}
		case "bankrupt": {
			const creditor = event.creditorId !== null ? playerName(state, event.creditorId) : "the bank";
			const transfer =
				event.transferred > 0 ? ` — ${event.transferred} CR transferred to ${creditor}` : "";
			const lines: LogLine[] = [
				{
					text: `${playerName(state, event.playerId)} declared bankruptcy${transfer}. Assets released.`,
					tone: "debt",
				},
			];
			if (event.winnerId !== null) {
				lines.push({
					text: `${playerName(state, event.winnerId)} wins — last commander standing.`,
					tone: "victory",
				});
			}
			return lines;
		}
		case "takeover":
			return [
				{
					text: `${playerName(state, event.playerId)} seized ${targetName(event.spaceIndex)} from ${playerName(state, event.sellerId)} for ${event.price} CR (Hostile Takeover).`,
					tone: "takeover",
				},
			];
		case "auction-bid":
			return [
				{
					text: `${playerName(state, event.playerId)} bids ${event.amount} CR for ${targetName(event.spaceIndex)}.`,
					tone: "auction",
				},
			];
		case "auction-drop":
			return [
				{
					text: `${playerName(state, event.playerId)} drops out of the ${targetName(event.spaceIndex)} auction.`,
					tone: "auction",
				},
			];
		case "auction-win":
			return [
				{
					text: `${playerName(state, event.playerId)} wins the Orbital Auction for ${targetName(event.spaceIndex)} at ${event.price} CR.`,
					tone: "auction",
				},
			];
		case "trade": {
			const parts: string[] = [];
			if (event.creditsProposer > 0) parts.push(`${event.creditsProposer} CR`);
			for (const index of event.spacesProposer) parts.push(targetName(index));
			for (const _ of event.thrustersProposer) parts.push("Escape Thruster");
			const given = parts.length > 0 ? parts.join(", ") : "nothing";
			const received: string[] = [];
			if (event.creditsRecipient > 0) received.push(`${event.creditsRecipient} CR`);
			for (const index of event.spacesRecipient) received.push(targetName(index));
			for (const _ of event.thrustersRecipient) received.push("Escape Thruster");
			const taken = received.length > 0 ? received.join(", ") : "nothing";
			return [
				{
					text: `${playerName(state, event.proposerId)} and ${playerName(state, event.recipientId)} completed a trade — ${given} for ${taken}.`,
					tone: "trade",
				},
			];
		}
		case "trade-declined":
			return [
				{
					text: `${playerName(state, event.recipientId)} declined ${playerName(state, event.proposerId)}'s trade offer.`,
					tone: "trade",
				},
			];
		case "time-limit": {
			const winner = playerName(state, event.winnerId);
			return [
				{
					text: `Turn Limit reached after ${event.round} rounds — ${winner} wins on net worth.`,
					tone: "time-limit",
				},
			];
		}
		case "card":
		case "card-kept":
			return [];
	}
}
