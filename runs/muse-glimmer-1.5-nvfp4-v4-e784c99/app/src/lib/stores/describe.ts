import { spaceAt } from "$lib/engine/board";
import { cardById, effectSummary } from "$lib/engine/cards";
import { isPurchasable } from "$lib/engine/economy";
import {
	BLACK_HOLE_FUEL_COST,
	EARTH_GRANT,
	type GameState,
	type LastMove,
	type PendingAction,
	type Player,
} from "$lib/engine/types";

/** Dispatch-log narration for a settled move (view-layer copy only). */
export function describeMove(state: GameState, move: LastMove): string[] {
	const player = state.players.find((p) => p.id === move.playerId);
	if (!player) return [];
	const roll = state.lastRoll;
	const lines: string[] = [];
	if (roll) lines.push(`${player.name} rolled ${roll[0]} + ${roll[1]} (${roll[0] + roll[1]})`);
	if (move.steps.length === 0) {
		if (player.inBlackHole) {
			lines.push(`Event Horizon lock — failed escape (failed roll ${player.blackHoleTurns} of 3)`);
		} else {
			lines.push(
				`${player.name} auto-burned ${BLACK_HOLE_FUEL_COST} CR thruster fuel — free from the Black Hole`,
			);
		}
		return lines;
	}
	if (move.escaped) lines.push(`Doubles! ${player.name} escaped the Event Horizon`);
	if (move.passedEarth) lines.push(`Earth Flyby: +${EARTH_GRANT} CR Mission Grant credited`);
	if (move.warpedFrom === 7) {
		lines.push(
			`${player.name} warped via Wormhole Alpha → Sector ${String(move.finalPosition).padStart(2, "0")}`,
		);
	} else if (move.warpedFrom === 21) {
		lines.push(
			`${player.name} warped via Wormhole Beta → Sector ${String(move.finalPosition).padStart(2, "0")}`,
		);
	}
	if (move.trapped) {
		lines.push(
			`Event Horizon lock — roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR thruster fuel`,
		);
	}
	return lines;
}

/** All dispatch-log entries for a settled engine state (pure; caller appends). */
export function describeSettled(state: GameState): string[] {
	const lines: string[] = [];
	if (state.lastMove) lines.push(...describeMove(state, state.lastMove));
	if (state.lastCardDraw) {
		const drawer = state.players.find((p) => p.id === state.lastCardDraw?.playerId);
		if (drawer)
			lines.push(
				`${drawer.name} drew ${cardById(state.lastCardDraw.cardId).title} — ${effectSummary(cardById(state.lastCardDraw.cardId).effect)}`,
			);
	}
	if (state.lastRent) {
		const payer = state.players.find((p) => p.id === state.lastRent?.payerId);
		const owner = state.players.find((p) => p.id === state.lastRent?.ownerId);
		if (payer && owner)
			lines.push(
				`${payer.name} docked at ${spaceAt(state.lastRent.spaceIndex).name} · ${state.lastRent.amount} CR rent transferred to ${owner.name}`,
			);
	} else if (
		state.lastMove &&
		state.phase === "awaitingAuction" &&
		state.pendingAction?.kind === "auction"
	) {
		const space = spaceAt(state.pendingAction.spaceIndex);
		lines.push(`Orbital Auction opened for ${space.name} — bidding is live`);
	} else if (state.lastMove && state.phase === "awaitingEndTurn") {
		const space = spaceAt(state.lastMove.finalPosition);
		const player = state.players.find((p) => p.id === state.lastMove?.playerId);
		if (
			player &&
			isPurchasable(space) &&
			!state.ownership[space.index] &&
			player.credits < space.price
		) {
			lines.push(`${player.name} passed on ${space.name} — insufficient credits`);
		}
	}
	return lines;
}

/** Log line when a liquidation settles the pending debt, else null. */
export function describeDebtSettled(
	next: GameState,
	pending: PendingAction | null,
	player: Player,
): string | null {
	if (pending?.kind !== "liquidation" || next.phase !== "awaitingEndTurn") return null;
	const creditor = pending.creditorId
		? next.players.find((p) => p.id === pending.creditorId)
		: undefined;
	return creditor ? `${player.name} settled ${pending.amount} CR debt to ${creditor.name}` : null;
}
