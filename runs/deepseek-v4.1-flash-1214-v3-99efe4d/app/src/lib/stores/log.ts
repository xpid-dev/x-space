import { getSpace } from "$lib/engine/board";
import type { CardChoice } from "$lib/engine/cardResolution";
import { type CardDefinition, getCard } from "$lib/engine/cards";
import { BLACK_HOLE_FUEL_COST, getSpaceName } from "$lib/engine/game";
import type { BlackHoleAction, GameEvent, GameState } from "$lib/engine/types";
import type { LogLine, LogTone } from "./logTypes";

export { describeEconomyEvent } from "./logEvents";
export type { LogEntry, LogLine, LogTone } from "./logTypes";

export function describeRoll(playerNameValue: string, next: GameState): LogLine {
	const move = next.lastMove;
	const roll = next.lastRoll;
	const sum = roll ? roll[0] + roll[1] : 0;
	if (!move) {
		if (next.phase === "liquidation" && next.debt?.reason === "fuel") {
			return {
				text: `${playerNameValue} rolls ${roll?.[0]} + ${roll?.[1]} — auto-launch fee due (${next.debt.amount} CR).`,
				tone: "debt",
			};
		}
		return {
			text: `${playerNameValue} rolls ${roll?.[0]} + ${roll?.[1]} — still caught in the Event Horizon.`,
			tone: "trap",
		};
	}
	if (move.escapedBlackHole === "doubles") {
		return {
			text: `${playerNameValue} rolls doubles (${roll?.[0]} + ${roll?.[1]}) and blasts free to ${getSpaceName(move.to)}.`,
			tone: "warp",
		};
	}
	if (move.escapedBlackHole === "auto-fuel") {
		return {
			text: `Event Horizon auto-launch: ${playerNameValue} pays ${BLACK_HOLE_FUEL_COST} CR and lands on ${getSpaceName(move.to)}.`,
			tone: "warp",
		};
	}
	if (move.escapedBlackHole === "thruster") {
		return {
			text: `${playerNameValue} burns a held Escape Thruster and launches to ${getSpaceName(move.to)}.`,
			tone: "warp",
		};
	}
	if (move.escapedBlackHole === "fuel") {
		return {
			text: `${playerNameValue} pays ${BLACK_HOLE_FUEL_COST} CR and launches to ${getSpaceName(move.to)}.`,
			tone: "warp",
		};
	}
	if (move.trappedByBlackHole) {
		return {
			text: `${playerNameValue} rolls ${roll?.[0]} + ${roll?.[1]} — trapped in the Event Horizon.`,
			tone: "trap",
		};
	}
	if (move.warp) {
		return {
			text: `${playerNameValue} rolls ${sum} — wormhole warp to ${getSpaceName(move.to)}${move.earthGrants > 0 ? " (+200 CR)" : ""}.`,
			tone: "warp",
		};
	}
	if (move.earthGrants > 0) {
		return {
			text: `${playerNameValue} rolls ${sum} — passes Earth, collects +200 CR.`,
			tone: "credit",
		};
	}
	return {
		text: `${playerNameValue} rolls ${sum} and advances to ${getSpaceName(move.to)}.`,
		tone: "move",
	};
}

export function describeCardResolution(state: GameState, choice: CardChoice): LogLine | null {
	const pending = state.pendingCard;
	if (!pending) return null;
	const player = state.players.find((candidate) => candidate.id === pending.playerId);
	if (!player) return null;
	return describeCardOutcome(getCard(pending.cardId) ?? null, player.name, choice, state);
}

export function describeTakeoverDecline(
	state: GameState,
	spaceIndex: number,
	playerNameValue: string,
): LogLine {
	const entry = state.ownership[spaceIndex];
	const seller = entry ? state.players.find((candidate) => candidate.id === entry.ownerId) : null;
	return {
		text: `${playerNameValue} declines the takeover of ${getSpaceName(spaceIndex)}${seller ? ` — rent to ${seller.name} applies` : ""}.`,
		tone: "move",
	};
}

export function describeBlackHoleChoice(
	playerNameValue: string,
	action: BlackHoleAction,
	next: GameState,
): LogLine | null {
	if (action === "stay") {
		return { text: `${playerNameValue} stays in the Event Horizon.`, tone: "trap" };
	}
	if (action === "thruster" && next.lastMove?.escapedBlackHole === "thruster") {
		return {
			text: `${playerNameValue} burns a held Escape Thruster and launches to ${getSpaceName(next.lastMove.to)}.`,
			tone: "warp",
		};
	}
	if (action === "pay" && next.lastMove?.escapedBlackHole === "fuel") {
		return {
			text: `${playerNameValue} burns ${BLACK_HOLE_FUEL_COST} CR of fuel and escapes to ${getSpaceName(next.lastMove.to)}.`,
			tone: "warp",
		};
	}
	return null;
}

export function rollTone(next: GameState): LogTone {
	if (next.lastMove?.escapedBlackHole || next.lastMove?.warp) return "warp";
	if (next.lastMove?.trappedByBlackHole || next.phase === "black-hole-choice") return "trap";
	if (next.lastMove?.earthGrants) return "credit";
	return next.lastMove ? "move" : "trap";
}

export function describeCardOutcome(
	card: CardDefinition | null,
	playerNameValue: string,
	choice: CardChoice,
	next: GameState,
): LogLine {
	const name = card?.name ?? "Unknown Card";
	const effect = card?.effect;
	if (!card || !effect) {
		return { text: `${playerNameValue} draws a card.`, tone: "card" };
	}
	if (effect.kind === "thruster") {
		if (choice === "keep") {
			return {
				text: `${playerNameValue} draws ${name} and keeps it — free Black Hole escape ready.`,
				tone: "card",
			};
		}
		return {
			text: `${playerNameValue} draws ${name} and discards it.`,
			tone: "card",
		};
	}
	if (effect.kind === "credit") {
		const amount =
			next.lastEvent?.type === "card" && next.lastEvent.amount !== undefined
				? next.lastEvent.amount
				: effect.amount;
		return {
			text: `${playerNameValue} draws ${name} — collects ${amount} CR.`,
			tone: "credit",
		};
	}
	if (effect.kind === "fee" || effect.kind === "per-level-fee") {
		const amount =
			next.lastEvent?.type === "debt"
				? next.lastEvent.amount
				: next.lastEvent?.type === "card" && next.lastEvent.amount !== undefined
					? next.lastEvent.amount
					: effect.kind === "fee"
						? effect.amount
						: 0;
		if (amount <= 0) {
			return { text: `${playerNameValue} draws ${name} — no fee due.`, tone: "card" };
		}
		if (next.phase === "liquidation") {
			return {
				text: `${playerNameValue} draws ${name} — ${amount} CR fee due.`,
				tone: "debt",
			};
		}
		return {
			text: `${playerNameValue} draws ${name} — pays ${amount} CR.`,
			tone: "card",
		};
	}
	return {
		text: `${playerNameValue} draws ${name} — ${card.summary}`,
		tone: "card",
	};
}

export function describeDebtCleared(previous: GameState, next: GameState): LogLine | null {
	if (previous.phase !== "liquidation" || !previous.debt) return null;
	if (next.phase === "liquidation" && next.debt === previous.debt) return null;
	const debtor = previous.players[previous.currentPlayerIndex];
	if (!debtor) return null;
	if (previous.debt.reason === "fuel") {
		const destination = next.lastMove ? ` to ${getSpaceName(next.lastMove.to)}` : "";
		return {
			text: `${debtor.name} clears the ${previous.debt.amount} CR fuel fee and launches${destination}.`,
			tone: "credit",
		};
	}
	return { text: `${debtor.name} is solvent again — debt cleared.`, tone: "credit" };
}

export function cardForEvent(event: GameEvent | null): CardDefinition | null {
	if (!event) return null;
	if (event.type === "card" || event.type === "card-kept") {
		return getCard(event.cardId);
	}
	return null;
}

export function spaceNameForEvent(event: GameEvent | null): string {
	if (event && (event.type === "takeover" || event.type === "buy")) {
		return getSpace(event.spaceIndex).name;
	}
	return "";
}
