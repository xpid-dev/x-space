import { enterAuction } from "./auction";
import { spaceAt } from "./board";
import { isPurchasable, mortgageValue, nextUpgradeLevel, sellValue, upgradeCost } from "./economy";
import {
	BOARD_SIZE,
	type GameState,
	type Ownership,
	type PendingAction,
	type Player,
} from "./types";

function assertIndex(spaceIndex: number): void {
	if (!Number.isInteger(spaceIndex) || spaceIndex < 0 || spaceIndex >= BOARD_SIZE) {
		throw new RangeError(`Space index out of range: ${spaceIndex}`);
	}
}

function currentPlayer(state: GameState): Player | undefined {
	return state.players[state.currentPlayerIndex];
}

function withPlayer(state: GameState, player: Player): GameState {
	return { ...state, players: state.players.map((p) => (p.id === player.id ? player : p)) };
}

function pendingIs(state: GameState, kind: PendingAction["kind"], spaceIndex: number): boolean {
	return state.pendingAction?.kind === kind && state.pendingAction.spaceIndex === spaceIndex;
}

export function acceptTakeover(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingTakeover" || !pendingIs(state, "takeover", spaceIndex)) return state;
	const pending = state.pendingAction;
	if (pending?.kind !== "takeover") return state;
	const player = currentPlayer(state);
	const ownership = state.ownership[spaceIndex];
	const space = spaceAt(spaceIndex);
	if (!player || !ownership || ownership.ownerId !== pending.ownerId || !isPurchasable(space))
		return state;
	const cost = 2 * space.price;
	if (player.credits < cost) return state;
	return {
		...state,
		players: state.players.map((p) =>
			p.id === player.id
				? { ...p, credits: p.credits - cost }
				: p.id === pending.ownerId
					? { ...p, credits: p.credits + cost }
					: p,
		),
		ownership: {
			...state.ownership,
			[spaceIndex]: { ownerId: player.id, upgradeLevel: 0, mortgaged: false },
		},
		phase: "awaitingEndTurn",
		pendingAction: null,
	};
}

export function declineTakeover(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingTakeover" || !pendingIs(state, "takeover", spaceIndex)) return state;
	return { ...state, phase: "awaitingEndTurn", pendingAction: null };
}

export function buyProperty(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingBuy" || !pendingIs(state, "buy", spaceIndex)) return state;
	const player = currentPlayer(state);
	if (!player || state.ownership[spaceIndex]) return state;
	const space = spaceAt(spaceIndex);
	if (!isPurchasable(space) || player.credits < space.price) return state;
	const ownership: Ownership = { ownerId: player.id, upgradeLevel: 0, mortgaged: false };
	return {
		...withPlayer(state, { ...player, credits: player.credits - space.price }),
		ownership: { ...state.ownership, [spaceIndex]: ownership },
		phase: "awaitingEndTurn",
		pendingAction: null,
	};
}

export function passProperty(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingBuy" || !pendingIs(state, "buy", spaceIndex)) return state;
	const player = currentPlayer(state);
	if (!player) return { ...state, phase: "awaitingEndTurn", pendingAction: null };
	// Passing opens an Orbital Auction; with <2 eligible bidders it falls
	// through to awaitingEndTurn and the space stays unowned.
	return enterAuction(state, spaceIndex, player.id);
}

export function buildUpgrade(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingUpgrade" || !pendingIs(state, "upgrade", spaceIndex)) return state;
	const player = currentPlayer(state);
	const nextLevel = nextUpgradeLevel(state, spaceIndex);
	if (!player || nextLevel === null || player.credits < upgradeCost(spaceIndex)) return state;
	const ownership = state.ownership[spaceIndex];
	if (!ownership || ownership.ownerId !== player.id) return state;
	return {
		...withPlayer(state, { ...player, credits: player.credits - upgradeCost(spaceIndex) }),
		ownership: { ...state.ownership, [spaceIndex]: { ...ownership, upgradeLevel: nextLevel } },
		phase: "awaitingEndTurn",
		pendingAction: null,
	};
}

export function declineUpgrade(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingUpgrade" || !pendingIs(state, "upgrade", spaceIndex)) return state;
	return { ...state, phase: "awaitingEndTurn", pendingAction: null };
}

/** After a liquidation action, pay the pending debt if now affordable. */
function maybePayDebt(state: GameState): GameState {
	const pending = state.pendingAction;
	if (pending?.kind !== "liquidation") return state;
	const player = currentPlayer(state);
	if (!player || player.credits < pending.amount) return state;
	const creditorId: string | null = pending.creditorId;
	return {
		...state,
		players: state.players.map((p) =>
			p.id === player.id
				? { ...p, credits: p.credits - pending.amount }
				: creditorId !== null && p.id === creditorId
					? { ...p, credits: p.credits + pending.amount }
					: p,
		),
		phase: "awaitingEndTurn",
		pendingAction: null,
		// Card debt (creditorId null) is paid into the void: no rent record.
		lastRent:
			creditorId === null
				? null
				: {
						payerId: player.id,
						ownerId: creditorId,
						amount: pending.amount,
						spaceIndex: pending.spaceIndex,
					},
	};
}

export function sellUpgrade(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingLiquidation" || state.pendingAction?.kind !== "liquidation")
		return state;
	const player = currentPlayer(state);
	const ownership = state.ownership[spaceIndex];
	if (!player || !ownership || ownership.ownerId !== player.id || ownership.upgradeLevel === 0)
		return state;
	const updated: GameState = {
		...withPlayer(state, { ...player, credits: player.credits + sellValue(spaceIndex) }),
		ownership: {
			...state.ownership,
			[spaceIndex]: {
				...ownership,
				upgradeLevel: (ownership.upgradeLevel - 1) as Ownership["upgradeLevel"],
			},
		},
	};
	return maybePayDebt(updated);
}

export function mortgage(state: GameState, spaceIndex: number): GameState {
	assertIndex(spaceIndex);
	if (state.phase !== "awaitingLiquidation" || state.pendingAction?.kind !== "liquidation")
		return state;
	const player = currentPlayer(state);
	const ownership = state.ownership[spaceIndex];
	if (
		!player ||
		!ownership ||
		ownership.ownerId !== player.id ||
		ownership.mortgaged ||
		ownership.upgradeLevel !== 0
	)
		return state;
	if (!isPurchasable(spaceAt(spaceIndex))) return state;
	const updated: GameState = {
		...withPlayer(state, { ...player, credits: player.credits + mortgageValue(spaceIndex) }),
		ownership: { ...state.ownership, [spaceIndex]: { ...ownership, mortgaged: true } },
	};
	return maybePayDebt(updated);
}

export function declareBankruptcy(state: GameState): GameState {
	if (state.phase !== "awaitingLiquidation" || state.pendingAction?.kind !== "liquidation")
		return state;
	const player = currentPlayer(state);
	if (!player) return state;
	const creditorId = state.pendingAction.creditorId;
	const ownership: Record<number, Ownership> = {};
	for (const [key, value] of Object.entries(state.ownership)) {
		if (value.ownerId !== player.id) ownership[Number(key)] = value;
	}
	const updated: GameState = {
		...state,
		players: state.players.map((p) =>
			p.id === player.id
				? { ...p, credits: 0, bankrupt: true, inBlackHole: false, blackHoleTurns: 0 }
				: p.id === creditorId
					? { ...p, credits: p.credits + player.credits }
					: p,
		),
		ownership,
		pendingAction: null,
	};
	const survivors = updated.players.filter((p) => !p.bankrupt);
	if (survivors.length === 1)
		return { ...updated, phase: "gameOver", winnerId: survivors[0]?.id ?? null };
	return { ...updated, phase: "awaitingEndTurn" };
}
