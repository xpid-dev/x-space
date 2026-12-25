import { getSpace } from "$lib/engine/board";
import { type CardChoice, resolveCard } from "$lib/engine/cardResolution";
import {
	buyProperty,
	mortgageValue,
	resolveTakeover as resolveTakeoverAction,
	upgradeProperty,
	upgradeSellValue,
} from "$lib/engine/economy";
import {
	endTurn,
	getCurrentPlayer,
	getSpaceName,
	resolveBlackHole,
	rollDiceAndMove,
} from "$lib/engine/game";
import { declareBankruptcy, mortgageProperty, sellUpgrade } from "$lib/engine/liquidation";
import type { BlackHoleAction } from "$lib/engine/types";
import type { ActionBridge } from "./actionGuard";
import {
	describeBlackHoleChoice,
	describeCardResolution,
	describeRoll,
	describeTakeoverDecline,
	rollTone,
} from "./log";

export function storeRoll(bridge: ActionBridge, queuedDice?: readonly [number, number]): void {
	const state = bridge.actionFor(["awaiting-roll"]);
	if (!state) return;
	const next = queuedDice ? rollDiceAndMove(state, { dice: queuedDice }) : rollDiceAndMove(state);
	if (next !== state) {
		const line = describeRoll(getCurrentPlayer(state).name, next);
		bridge.addLog(line.text, rollTone(next));
		bridge.logEvent(next);
	}
	bridge.commit(next);
}

export function storeResolveChoice(bridge: ActionBridge, action: BlackHoleAction): void {
	const state = bridge.actionFor(["black-hole-choice"]);
	if (!state) return;
	const next = resolveBlackHole(state, action);
	if (next === state) return;
	const line = describeBlackHoleChoice(getCurrentPlayer(state).name, action, next);
	if (line) bridge.addLog(line.text, line.tone);
	bridge.logEvent(next);
	bridge.commit(next);
}

export function storeBuy(bridge: ActionBridge, decision: boolean): void {
	const state = bridge.actionFor(["buy-decision"]);
	if (!state) return;
	const next = buyProperty(state, decision);
	if (next === state) return;
	bridge.logEvent(next);
	bridge.commit(next);
}

export function storeUpgrade(bridge: ActionBridge, build: boolean): void {
	const state = bridge.actionFor(["upgrade-decision"]);
	if (!state) return;
	const player = getCurrentPlayer(state);
	const prompt = state.pendingPrompt;
	const next = upgradeProperty(state, build);
	if (next === state) return;
	if (build) {
		bridge.logEvent(next);
	} else if (prompt) {
		bridge.addLog(`${player.name} leaves ${getSpaceName(prompt.spaceIndex)} unimproved.`, "move");
	}
	bridge.commit(next);
}

export function storeResolveTakeover(bridge: ActionBridge, accept: boolean): void {
	const state = bridge.actionFor(["takeover-decision"]);
	if (!state) return;
	const prompt = state.pendingPrompt;
	const player = getCurrentPlayer(state);
	const next = resolveTakeoverAction(state, accept);
	if (next === state) return;
	if (!accept && prompt) {
		const line = describeTakeoverDecline(state, prompt.spaceIndex, player.name);
		bridge.addLog(line.text, line.tone);
	}
	bridge.logEvent(next);
	bridge.commit(next);
}

export function storeResolveCard(bridge: ActionBridge, choice: CardChoice = "acknowledge"): void {
	const state = bridge.actionFor(["card-draw"]);
	if (!state?.pendingCard) return;
	const next = resolveCard(state, choice);
	if (next === state) return;
	const line = describeCardResolution(state, choice);
	if (line) bridge.addLog(line.text, line.tone);
	if (next.lastEvent && next.lastEvent.type !== "card" && next.lastEvent.type !== "card-kept") {
		bridge.logEvent(next);
	}
	bridge.commit(next);
}

export function storeSellUpgrade(bridge: ActionBridge, index: number): void {
	const state = bridge.actionFor(["liquidation"]);
	if (!state) return;
	const space = getSpace(index);
	const entry = state.ownership[index];
	const next = sellUpgrade(state, index);
	if (next === state) return;
	if (space.kind === "property" && entry) {
		bridge.logEvent(next, {
			type: "sell-upgrade",
			playerId: entry.ownerId,
			spaceIndex: index,
			soldLevel: entry.level,
			amount: upgradeSellValue(space),
		});
	}
	if (next.lastEvent && next.lastEvent.type !== "sell-upgrade") {
		bridge.logEvent(next);
	}
	bridge.logDebtCleared(state, next);
	bridge.commit(next);
}

export function storeMortgage(bridge: ActionBridge, index: number): void {
	const state = bridge.actionFor(["liquidation"]);
	if (!state) return;
	const space = getSpace(index);
	const entry = state.ownership[index];
	const next = mortgageProperty(state, index);
	if (next === state) return;
	if ((space.kind === "property" || space.kind === "galaxy") && entry) {
		bridge.logEvent(next, {
			type: "mortgage",
			playerId: entry.ownerId,
			spaceIndex: index,
			amount: mortgageValue(space),
		});
	}
	if (next.lastEvent && next.lastEvent.type !== "mortgage") {
		bridge.logEvent(next);
	}
	bridge.logDebtCleared(state, next);
	bridge.commit(next);
}

export function storeDeclareBankruptcy(bridge: ActionBridge): void {
	const state = bridge.actionFor(["liquidation"]);
	if (!state) return;
	const debtor = state.players[state.currentPlayerIndex];
	const next = declareBankruptcy(state);
	if (next === state) return;
	if (next.lastEvent?.type === "time-limit" && debtor) {
		bridge.addLog(`${debtor.name} declared bankruptcy. Assets released.`, "debt");
	}
	bridge.logEvent(next);
	bridge.commit(next);
}

export function storeEndTurn(bridge: ActionBridge): void {
	const state = bridge.actionFor(["awaiting-end-turn"]);
	if (!state) return;
	const next = endTurn(state);
	if (next === state) return;
	if (next.phase === "game-over" && next.victoryReason === "turn-limit") {
		bridge.logEvent(next);
	} else {
		const following = getCurrentPlayer(next);
		bridge.addLog(`Incoming transmission — ${following.name}'s turn.`, "turn");
	}
	bridge.commit(next);
}
