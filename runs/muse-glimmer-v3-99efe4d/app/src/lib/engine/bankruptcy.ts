import { activePlayer, nextNonBankruptIndex } from "./players";
import type { ActionResult, GameState } from "./types";

export function declareBankruptcy(
	state: GameState,
	debtorId: number,
	creditorId: number | null,
): ActionResult {
	if (debtorId !== state.currentPlayerIndex)
		return { state, ok: false, reason: "not the current player" };
	const debtor = activePlayer(state);
	if (!debtor || debtor.bankrupt) return { state, ok: false, reason: "debtor unavailable" };
	if (creditorId !== null) {
		if (creditorId === debtorId)
			return { state, ok: false, reason: "creditor cannot be the debtor" };
		const creditor = state.players[creditorId];
		if (!creditor || creditor.bankrupt) return { state, ok: false, reason: "creditor unavailable" };
	}
	const remaining = debtor.credits;
	const properties = { ...state.properties };
	if (creditorId === null) {
		for (const [index, prop] of Object.entries(properties)) {
			if (prop.ownerId === debtorId) delete properties[Number(index)];
		}
	} else {
		for (const [index, prop] of Object.entries(properties)) {
			if (prop.ownerId === debtorId) {
				properties[Number(index)] = { ...prop, ownerId: creditorId };
			}
		}
	}
	const players = state.players.map((p) => {
		if (p.id === debtorId) {
			return { ...p, bankrupt: true, credits: 0, inBlackHole: false, blackHoleTurns: 0 };
		}
		if (p.id === creditorId) return { ...p, credits: p.credits + remaining };
		return { ...p };
	});
	// Elimination ends the debtor's turn: advance immediately to the next
	// surviving player so a bankrupt ship can never roll again. When a
	// sole survivor remains this lands on the winner (winnerId gates
	// further rolls); when all are bankrupt the index is left unchanged.
	const nextIndex = nextNonBankruptIndex({ ...state, players }, debtorId);
	return {
		state: {
			...state,
			players,
			properties,
			currentPlayerIndex: nextIndex ?? state.currentPlayerIndex,
			dice: null,
		},
		ok: true,
	};
}
