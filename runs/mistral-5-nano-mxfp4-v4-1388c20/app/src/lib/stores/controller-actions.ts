import {
	cancelUpgrade as cancelUpgradeDebt,
	mortgageProperty,
	payDebt,
	sellUpgrade,
	skipUpgrade as skipUpgradeDebt,
} from "$lib/engine/assets";
import { BOARD } from "$lib/engine/board";
import { declareBankruptcy } from "$lib/engine/game";
import { mortgageValue, upgradeResaleValue } from "$lib/engine/rules";
import { activePlayer } from "$lib/engine/state";
import type { CardId, Dice, GameState, RandomSource } from "$lib/engine/types";
import {
	buildAction,
	buyAction,
	buyTakeoverAction,
	endTurnAction,
	passAction,
	passTakeoverAction,
	resolveCardAction,
} from "./action-transitions";
import {
	errorMessage,
	payFuelTransition,
	rollTransition,
	takeDice,
	tierName,
	useThrustersTransition,
} from "./controller-utils";
import type { DiceSource } from "./dice";
import type { TransitionAction } from "./transition";

export interface ControllerActionContext {
	queue: Dice[];
	cardQueue: CardId[];
	strict: boolean;
	diceSource: DiceSource;
	randomSource: RandomSource;
}

export interface ControllerActionHost {
	state: GameState | null;
	error: string | null;
	canHumanAct(): boolean;
	actionContext(): ControllerActionContext;
	commit(
		next: GameState,
		action: TransitionAction,
		messages?: readonly string[],
		queue?: Dice[],
		cardQueue?: CardId[],
	): void;
}

export function roll(host: ControllerActionHost, requestedDice?: Dice): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "awaiting-roll") return;
	const context = host.actionContext();
	try {
		const taken = takeDice(context.queue, context.strict, context.diceSource, requestedDice);
		if (!taken) {
			host.error = "No deterministic dice remaining. Reload with a longer ?rolls= queue.";
			return;
		}
		const transition = rollTransition(
			state,
			taken.dice,
			context.randomSource,
			context.cardQueue[0],
			context.cardQueue,
		);
		host.commit(
			transition.next,
			"roll",
			transition.messages,
			taken.queue,
			transition.remainingCards,
		);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function endTurn(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "awaiting-end" && state?.phase.status !== "black-hole-payment")
		return;
	try {
		const transition = endTurnAction(state);
		host.commit(transition.next, "end-turn", transition.messages);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function payFuel(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "black-hole-payment") return;
	const context = host.actionContext();
	try {
		const transition = payFuelTransition(
			state,
			context.randomSource,
			context.cardQueue[0],
			context.cardQueue,
		);
		host.commit(
			transition.next,
			"fuel",
			transition.messages,
			context.queue,
			transition.remainingCards,
		);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function useThrusters(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "black-hole-payment") return;
	const context = host.actionContext();
	try {
		const transition = useThrustersTransition(
			state,
			context.randomSource,
			context.cardQueue[0],
			context.cardQueue,
		);
		host.commit(
			transition.next,
			"thrusters",
			transition.messages,
			context.queue,
			transition.remainingCards,
		);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function resolveCard(host: ControllerActionHost, keep = false): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "card") return;
	try {
		const transition = resolveCardAction(state, keep, host.actionContext().randomSource);
		host.commit(transition.next, "card", transition.messages);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function buy(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "purchase") return;
	try {
		const transition = buyAction(state);
		host.commit(transition.next, "buy", transition.messages);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function pass(host: ControllerActionHost): boolean {
	if (!host.canHumanAct()) return false;
	const state = host.state;
	if (state?.phase.status !== "purchase") return false;
	try {
		const transition = passAction(state);
		host.commit(transition.next, "pass", transition.messages);
		return host.error === null;
	} catch (error) {
		host.error = errorMessage(error);
		return false;
	}
}

export function buyTakeover(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "takeover") return;
	try {
		const transition = buyTakeoverAction(state);
		host.commit(transition.next, "takeover", transition.messages);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function passTakeover(host: ControllerActionHost): boolean {
	if (!host.canHumanAct()) return false;
	const state = host.state;
	if (state?.phase.status !== "takeover") return false;
	try {
		const transition = passTakeoverAction(state);
		host.commit(transition.next, "pass-takeover", transition.messages);
		return host.error === null;
	} catch (error) {
		host.error = errorMessage(error);
		return false;
	}
}

export function build(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "upgrade") return;
	try {
		const transition = buildAction(state);
		host.commit(transition.next, "build", transition.messages);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function skipUpgrade(host: ControllerActionHost): boolean {
	if (!host.canHumanAct()) return false;
	const state = host.state;
	if (state?.phase.status !== "upgrade") return false;
	try {
		const player = activePlayer(state);
		const space = BOARD[state.phase.spaceIndex];
		host.commit(skipUpgradeDebt(state), "skip-upgrade", [
			`${player.name} skipped the upgrade on ${space.name}.`,
		]);
		return host.error === null;
	} catch (error) {
		host.error = errorMessage(error);
		return false;
	}
}

export function cancelUpgrade(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "liquidation" || state.phase.continuation.kind !== "upgrade") return;
	try {
		const player = activePlayer(state);
		const space = BOARD[state.phase.spaceIndex];
		const targetTier = state.phase.continuation.targetTier;
		host.commit(cancelUpgradeDebt(state), "cancel-upgrade", [
			`${player.name} canceled ${tierName(targetTier)} on ${space.name}; no upgrade fee charged.`,
		]);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function sell(host: ControllerActionHost, spaceIndex: number): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "liquidation") return;
	try {
		const player = activePlayer(state);
		const asset = state.assets.find((candidate) => candidate.spaceIndex === spaceIndex);
		const space = BOARD[spaceIndex];
		if (!asset || asset.tier === 0) return;
		host.commit(sellUpgrade(state, spaceIndex), "sell", [
			`${player.name} sold ${tierName(asset.tier)} from ${space.name} for ${upgradeResaleValue(space.basePrice)} CR.`,
		]);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function mortgage(host: ControllerActionHost, spaceIndex: number): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "liquidation") return;
	try {
		const player = activePlayer(state);
		const space = BOARD[spaceIndex];
		host.commit(mortgageProperty(state, spaceIndex), "mortgage", [
			`${player.name} mortgaged ${space.name} for ${mortgageValue(space.basePrice)} CR.`,
		]);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function payDebtAction(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "liquidation") return;
	try {
		const player = activePlayer(state);
		const phase = state.phase;
		const creditor =
			phase.creditorId === null
				? null
				: state.players.find((candidate) => candidate.id === phase.creditorId);
		const next = payDebt(state);
		const messages = [
			`${player.name} paid ${phase.debt} CR${creditor ? ` to ${creditor.name}` : " to the bank"}.`,
		];
		if (phase.continuation.kind === "upgrade") {
			const space = BOARD[phase.spaceIndex];
			messages.push(
				`${player.name} completed ${tierName(phase.continuation.targetTier)} on ${space.name}.`,
			);
		}
		host.commit(next, "pay-debt", messages);
	} catch (error) {
		host.error = errorMessage(error);
	}
}

export function bankrupt(host: ControllerActionHost): void {
	if (!host.canHumanAct()) return;
	const state = host.state;
	if (state?.phase.status !== "liquidation") return;
	try {
		const player = activePlayer(state);
		const phase = state.phase;
		const creditor =
			phase.creditorId === null
				? null
				: state.players.find((candidate) => candidate.id === phase.creditorId);
		const next = declareBankruptcy(state);
		const messages = [`${player.name} is bankrupt; their assets returned to orbit.`];
		if (creditor)
			messages.push(`${creditor.name} received ${player.credits} CR from ${player.name}.`);
		const victoryPhase = next.phase;
		if (victoryPhase.status === "victory") {
			const winner = next.players.find((candidate) => candidate.id === victoryPhase.winnerId);
			messages.push(`${winner?.name ?? "Player"} wins the match.`);
		}
		host.commit(next, "bankrupt", messages);
	} catch (error) {
		host.error = errorMessage(error);
	}
}
