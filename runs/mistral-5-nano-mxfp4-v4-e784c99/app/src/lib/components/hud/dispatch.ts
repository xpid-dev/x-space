import { getSpace } from "$lib/engine/board";
import { cardById } from "$lib/engine/cards";
import type { EconomyEvent, MovementEvent } from "$lib/engine/types";

export const MISSION_LAUNCHED = "MISSION LAUNCHED · FLEET CLEARED FOR DEPARTURE";

export function movementMessage(event: MovementEvent, playerName: (id: number) => string): string {
	const name = playerName(event.playerId);
	switch (event.type) {
		case "earth-grant":
			return `EARTH FLYBY · +${event.amount} CR Mission Grant credited`;
		case "wormhole-enter":
			return `${name} entered ${getSpace(event.from).name}`;
		case "wormhole-warp":
			return `${name} warped via ${getSpace(event.from).name} → Sector ${event.to}`;
		case "black-hole-capture":
			return `EVENT HORIZON LOCK · ${name} trapped at Sector 14`;
		case "black-hole-trapped":
			return "Event Horizon lock · roll doubles or burn 50 CR fuel; third non-double charges fuel or enters liquidation";
		case "black-hole-escape":
			if (event.method === "doubles") return `${name} escaped on doubles · flight resumed`;
			if (event.method === "thruster") return `${name} escaped on Escape Thrusters · no fuel spent`;
			return `${name} escaped on thruster fuel · Event Horizon released`;
		case "fuel-paid":
			return `${name} burned ${event.amount} CR thruster fuel`;
	}
}

export function economyMessage(event: EconomyEvent, playerName: (id: number) => string): string {
	const name =
		event.type === "victory"
			? playerName(event.winnerId)
			: "playerId" in event
				? playerName(event.playerId)
				: playerName(event.debtorId);
	switch (event.type) {
		case "debt-due":
			return `LIQUIDATION REQUIRED · ${name} owes ${event.amount} CR · ${getSpace(event.space).name}`;
		case "rent-paid": {
			const creditor = playerName(event.creditorId);
			return event.amount === 0
				? `${getSpace(event.space).name} rent waived · mortgage active`
				: `${name} docked at ${getSpace(event.space).name} · ${event.amount} CR rent transferred to ${creditor}`;
		}
		case "property-purchased":
			return `${name} acquired ${getSpace(event.space).name} · −${event.price} CR`;
		case "purchase-passed":
			return `${name} passed on ${getSpace(event.space).name} · Orbital Auction started`;
		case "upgrade-built":
			return `${event.tier === 4 ? "Starbase online" : `Outpost ${event.tier} online`} at ${getSpace(event.space).name} · −${event.cost} CR`;
		case "landing-skipped":
			return `${name} skipped upgrades at ${getSpace(event.space).name}`;
		case "structure-sold":
			return `${name} sold tier ${event.tier} at ${getSpace(event.space).name} · +${event.refund} CR`;
		case "asset-mortgaged":
			return `${name} mortgaged ${getSpace(event.space).name} · +${event.amount} CR`;
		case "asset-refinanced":
			return `${name} refinanced ${getSpace(event.space).name} · −${event.amount} CR`;
		case "debt-paid": {
			if (event.reason === "fee" && event.space === 14)
				return `${name} burned ${event.amount} CR thruster fuel · Event Horizon released`;
			const creditor = event.creditorId === null ? "MISSION CONTROL" : playerName(event.creditorId);
			return `${name} paid ${event.amount} CR to ${creditor} · debt cleared`;
		}
		case "player-bankrupt": {
			const creditor = event.creditorId === null ? "MISSION CONTROL" : playerName(event.creditorId);
			return `${name} declared bankrupt · ${event.amount} CR transferred to ${creditor} · sectors released`;
		}
		case "victory":
			return event.reason === "turn-limit"
				? `MISSION ACCOMPLISHED · ${playerName(event.winnerId)} leads the final Turn Limit standings`
				: `MISSION ACCOMPLISHED · ${playerName(event.winnerId)} is the last active commander`;
		case "card-resolved": {
			const card = cardById(event.cardId);
			return `${name} drew ${card.name} · ${event.deck === "anomaly" ? "COSMIC ANOMALY" : "SUBSPACE TRANSMISSION"}`;
		}
		case "card-awarded":
			return `${cardById(event.cardId).name} · +${event.amount} CR credited to ${name}`;
		case "card-fee-paid":
			return `${cardById(event.cardId).name} · ${name} paid ${event.amount} CR to Mission Control`;
		case "card-kept":
			return `${name} kept Escape Thrusters · available in the Command Deck`;
		case "takeover-completed": {
			const seller = playerName(event.sellerId);
			return `HOSTILE TAKEOVER · ${name} acquired ${getSpace(event.space).name} from ${seller} · −${event.price} CR`;
		}
		case "takeover-declined":
			return `${name} declined takeover of ${getSpace(event.space).name} · normal rent resolves`;
		case "thruster-used":
			return `${name} used Escape Thrusters · Event Horizon released · 0 CR fuel`;
		case "debt-cancelled":
			return `${name} cancelled the ${event.amount} CR Event Horizon debt with Escape Thrusters`;
		case "auction-started":
			return `ORBITAL AUCTION · ${getSpace(event.space).name} · ${event.reason === "unaffordable" ? "landing unaffordable" : `${name} passed`}`;
		case "auction-bid":
			return `AUCTION BID · ${name} bid ${event.amount} CR for ${getSpace(event.space).name}`;
		case "auction-drop":
			return `${name} dropped out of the ${getSpace(event.space).name} auction`;
		case "auction-won":
			return `AUCTION WON · ${name} acquired ${getSpace(event.space).name} · −${event.price} CR`;
		case "auction-all-pass":
			return `AUCTION CLOSED · ${getSpace(event.space).name} remains unowned`;
		case "trade-offered": {
			const recipient = playerName(event.recipientId);
			return `TRADE OFFER · ${name} proposed assets to ${recipient}`;
		}
		case "trade-completed": {
			const recipient = playerName(event.recipientId);
			return `TRADE COMPLETE · ${name} ↔ ${recipient} · assets and credits transferred`;
		}
		case "trade-declined": {
			const recipient = playerName(event.recipientId);
			return `TRADE DECLINED · ${recipient} rejected ${name}'s proposal`;
		}
	}
}
