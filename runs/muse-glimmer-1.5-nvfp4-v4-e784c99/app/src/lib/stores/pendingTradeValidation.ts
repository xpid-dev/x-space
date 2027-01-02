import { spaceAt } from "$lib/engine/board";
import { isPurchasable } from "$lib/engine/economy";
import type { Player } from "$lib/engine/types";
import { inBoardRange, isInt, isRecord } from "./guards";

/** Structural + ownership/balance validation of a v3 pendingTrade. */
export function isValidPendingTrade(
	value: Record<string, unknown>,
	players: readonly Player[],
): boolean {
	const offer = value.pendingTrade;
	if (offer === null) return true;
	if (!isRecord(offer)) return false;
	const proposer = players.find((p) => p.id === offer.proposerId);
	const recipient = players.find((p) => p.id === offer.recipientId);
	if (!proposer || !recipient || proposer.id === recipient.id) return false;
	if (proposer.bankrupt || recipient.bankrupt) return false;
	if (value.phase !== "awaitingRoll" && value.phase !== "awaitingEndTurn") return false;
	if (value.pendingAction !== null) return false;
	if (!isInt(offer.creditsFromProposer) || offer.creditsFromProposer < 0) return false;
	if (!isInt(offer.creditsFromRecipient) || offer.creditsFromRecipient < 0) return false;
	if (
		offer.creditsFromProposer > proposer.credits ||
		offer.creditsFromRecipient > recipient.credits
	)
		return false;
	if (!Array.isArray(offer.spacesFromProposer) || !Array.isArray(offer.spacesFromRecipient))
		return false;
	if (
		typeof offer.thrustersFromProposer !== "boolean" ||
		typeof offer.thrustersFromRecipient !== "boolean"
	)
		return false;
	const fromProposer: unknown[] = offer.spacesFromProposer;
	const fromRecipient: unknown[] = offer.spacesFromRecipient;
	const ownership = isRecord(value.ownership) ? value.ownership : {};
	const tradable = (idx: unknown, giver: Player): boolean => {
		// Range-check before spaceAt: it throws RangeError off-board, and
		// loadGame must reject a corrupt save (null), never crash on it.
		if (!isInt(idx) || !inBoardRange(idx) || !isPurchasable(spaceAt(idx))) return false;
		const o = ownership[idx];
		return isRecord(o) && o.ownerId === giver.id && o.upgradeLevel === 0 && o.mortgaged === false;
	};
	if (new Set(fromProposer).size !== fromProposer.length) return false;
	if (new Set(fromRecipient).size !== fromRecipient.length) return false;
	if (!fromProposer.every((idx) => tradable(idx, proposer))) return false;
	if (!fromRecipient.every((idx) => tradable(idx, recipient))) return false;
	if (fromProposer.some((idx) => fromRecipient.includes(idx))) return false;
	if (offer.thrustersFromProposer && !proposer.hasEscapeThrusters) return false;
	if (offer.thrustersFromRecipient && !recipient.hasEscapeThrusters) return false;
	if (offer.thrustersFromProposer && recipient.hasEscapeThrusters && !offer.thrustersFromRecipient)
		return false;
	if (offer.thrustersFromRecipient && proposer.hasEscapeThrusters && !offer.thrustersFromProposer)
		return false;
	return !(
		offer.creditsFromProposer === 0 &&
		offer.creditsFromRecipient === 0 &&
		fromProposer.length === 0 &&
		fromRecipient.length === 0 &&
		!offer.thrustersFromProposer &&
		!offer.thrustersFromRecipient
	);
}
