import { DECK_LABELS, describeEffect, effectTone } from "$lib/card-copy";
import { spaceAt } from "$lib/engine/board";
import { CARDS } from "$lib/engine/cards";
import type { GameState, MoveEvent } from "$lib/engine/types";

/**
 * Human-readable rendering of engine events for the HUD activity log.
 * The store owns the log; this is the single formatter — no second event
 * renderer may exist in the view layer.
 */

export type LogTone = "info" | "good" | "warn" | "bad";

export interface LogEntry {
	readonly id: number;
	readonly text: string;
	readonly tone: LogTone;
}

export interface LogLine {
	readonly text: string;
	readonly tone: LogTone;
}

export function formatEvents(events: readonly MoveEvent[], state: GameState): readonly LogLine[] {
	const lines: LogLine[] = [];
	const name = (id: string): string => state.players.find((p) => p.id === id)?.name ?? id;
	const spaceNameOf = (playerId: string): string => {
		const p = state.players.find((x) => x.id === playerId);
		return p ? spaceAt(p.pos).name : "orbit";
	};
	for (const e of events) {
		switch (e.type) {
			case "earth-grant":
				lines.push({ text: `+${e.amount} cr — Mission Grant (Earth)`, tone: "good" });
				break;
			case "warped":
				lines.push({ text: `Wormhole warp → ${spaceAt(e.to).name}`, tone: "info" });
				break;
			case "trapped":
				lines.push({ text: "Caught in the Event Horizon!", tone: "warn" });
				break;
			case "escaped":
				lines.push({
					text:
						e.via === "doubles"
							? "Doubles — escape velocity reached!"
							: e.via === "auto"
								? "Fuel auto-paid — released in place"
								: e.via === "thrusters"
									? "Escape Thrusters fired — released in place"
									: "Fuel paid — released in place",
					tone: "warn",
				});
				break;
			case "card-drawn":
				lines.push({
					text: `${name(e.playerId)} drew ${CARDS[e.cardId]?.name ?? e.cardId} — ${DECK_LABELS[e.deck]}`,
					tone: "info",
				});
				break;
			case "card-effect":
				lines.push({ text: describeEffect(e.effect), tone: effectTone(e.effect) });
				break;
			case "takeover":
				lines.push({
					text: `${name(e.playerId)} seized ${spaceAt(e.spaceIndex).name} from ${name(e.ownerId)} for ${String(e.price)} cr`,
					tone: "good",
				});
				break;
			case "purchased":
				lines.push({
					text: `${name(e.playerId)} bought ${spaceAt(e.spaceIndex).name} for ${e.price} cr`,
					tone: "good",
				});
				break;
			case "passed":
				lines.push({
					text: `${name(e.playerId)} passed on ${spaceAt(e.spaceIndex).name}`,
					tone: "info",
				});
				break;
			case "auction-opened":
				lines.push({
					text: `Orbital Auction — ${spaceAt(e.spaceIndex).name} starts at ${e.openingBid} cr`,
					tone: "warn",
				});
				break;
			case "auction-bid":
				lines.push({
					text: `${name(e.playerId)} bids ${e.amount} cr`,
					tone: "info",
				});
				break;
			case "auction-dropped":
				lines.push({ text: `${name(e.playerId)} drops out of the auction`, tone: "info" });
				break;
			case "auction-won":
				lines.push({
					text: `${name(e.playerId)} won ${spaceAt(e.spaceIndex).name} at auction for ${e.amount} cr`,
					tone: "good",
				});
				break;
			case "auction-failed":
				lines.push({
					text: `The auction for ${spaceAt(e.spaceIndex).name} collapsed — it stays unclaimed`,
					tone: "warn",
				});
				break;
			case "trade-executed": {
				const from = name(e.fromId);
				const to = name(e.toId);
				const parts: string[] = [];
				if (e.creditsFrom > 0) parts.push(`${String(e.creditsFrom)} cr from ${from}`);
				if (e.creditsTo > 0) parts.push(`${String(e.creditsTo)} cr from ${to}`);
				if (e.spacesFrom.length > 0) {
					parts.push(`${e.spacesFrom.map((i) => spaceAt(i).name).join(", ")} (${from} → ${to})`);
				}
				if (e.spacesTo.length > 0) {
					parts.push(`${e.spacesTo.map((i) => spaceAt(i).name).join(", ")} (${to} → ${from})`);
				}
				if (e.thrustersFrom > 0) parts.push(`${String(e.thrustersFrom)} thruster(s) from ${from}`);
				if (e.thrustersTo > 0) parts.push(`${String(e.thrustersTo)} thruster(s) from ${to}`);
				lines.push({
					text: `Trade executed — ${parts.join("; ")}`,
					tone: "good",
				});
				break;
			}
			case "rent-charged":
				lines.push({
					text: `${name(e.payerId)} paid ${e.amount} cr rent to ${name(e.ownerId)} (${spaceNameOf(e.payerId)})`,
					tone: "bad",
				});
				break;
			case "debt-created":
				lines.push({
					text:
						e.cause === "card"
							? `${name(e.playerId)} can't afford ${String(e.amount)} cr — liquidate or go bankrupt`
							: `${name(e.playerId)} can't afford ${String(e.amount)} cr rent — liquidate or go bankrupt`,
					tone: "bad",
				});
				break;
			case "debt-settled":
				lines.push({
					text: `${name(e.playerId)} settled ${e.amount} cr of debt`,
					tone: "good",
				});
				break;
			case "upgraded":
				lines.push({
					text: `${name(e.playerId)} built ${e.structure === "starbase" ? "a Starbase" : "an Outpost"} on ${spaceAt(e.spaceIndex).name} (−${e.cost} cr)`,
					tone: "good",
				});
				break;
			case "sold":
				lines.push({
					text: `${name(e.playerId)} sold ${e.structure === "starbase" ? "a Starbase" : "an Outpost"} on ${spaceAt(e.spaceIndex).name} for ${e.refund} cr`,
					tone: "info",
				});
				break;
			case "mortgaged":
				lines.push({
					text: `${name(e.playerId)} mortgaged ${spaceAt(e.spaceIndex).name} for ${e.value} cr`,
					tone: "warn",
				});
				break;
			case "redeemed":
				lines.push({
					text: `${name(e.playerId)} redeemed the mortgage on ${spaceAt(e.spaceIndex).name} (−${String(e.cost)} cr)`,
					tone: "good",
				});
				break;
			case "bankrupt":
				lines.push({
					text: e.creditorId
						? `${name(e.playerId)} is bankrupt — estate transferred to ${name(e.creditorId)}`
						: `${name(e.playerId)} is bankrupt — estate released to the bank`,
					tone: "bad",
				});
				break;
			case "game-over":
				lines.push({ text: `${name(e.winnerId)} wins the sector!`, tone: "good" });
				break;
			case "rolled":
			case "moved":
			case "fuel-paid":
				break;
		}
	}
	return lines;
}
