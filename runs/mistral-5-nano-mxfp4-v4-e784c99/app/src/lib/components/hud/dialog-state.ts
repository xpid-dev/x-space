import { getSpace } from "$lib/engine/board";
import { cardById } from "$lib/engine/cards";
import {
	type LiquidationRecovery as EngineLiquidationRecovery,
	liquidationRecovery as recoveryFor,
} from "$lib/engine/liquidation";
import type {
	GameState,
	LiquidationResolution,
	PropertySpace,
	Resolution,
	Space,
	StructureTier,
	VictoryReason,
} from "$lib/engine/types";
import type { ActionRequest } from "./action-types";

export type ResetExitPhase = "idle" | "exiting" | "committed";

export interface ResetExitTransition {
	phase: ResetExitPhase;
	emitReset: boolean;
}

/** A reset must not unmount the dialog before Bits UI finishes its exit. */
export function requestResetExit(
	phase: ResetExitPhase,
	reducedMotion: boolean,
): ResetExitTransition {
	if (phase !== "idle") return { phase, emitReset: false };
	if (reducedMotion) return { phase: "committed", emitReset: true };
	return { phase: "exiting", emitReset: false };
}

export function completeResetExit(phase: ResetExitPhase): ResetExitTransition {
	if (phase !== "exiting") return { phase, emitReset: false };
	return { phase: "committed", emitReset: true };
}

export interface DialogExitSnapshot {
	resetPhase: ResetExitPhase;
	displayedResolution: Resolution | null;
	pendingResolution: Resolution | null;
	dialogOpen: boolean;
}

export interface DialogExitCompletion extends DialogExitSnapshot {
	emitReset: boolean;
}

/** Finish an exit even when Help suspended the dialog; a queued resolution stays ready to reopen. */
export function completeDialogExit(
	snapshot: DialogExitSnapshot,
	suspended: boolean,
): DialogExitCompletion {
	const reset = completeResetExit(snapshot.resetPhase);
	if (reset.emitReset) {
		return {
			...snapshot,
			resetPhase: reset.phase,
			displayedResolution: null,
			pendingResolution: null,
			dialogOpen: false,
			emitReset: true,
		};
	}
	if (suspended) {
		return {
			...snapshot,
			displayedResolution: snapshot.pendingResolution ? snapshot.displayedResolution : null,
			resetPhase: reset.phase,
			dialogOpen: false,
			emitReset: false,
		};
	}
	const next = snapshot.pendingResolution;
	return {
		...snapshot,
		resetPhase: reset.phase,
		displayedResolution: next ?? null,
		pendingResolution: null,
		dialogOpen: next !== null,
		emitReset: false,
	};
}

export function propertySpace(space: Space): PropertySpace {
	if (space.kind !== "property") throw new Error(`Expected a property at sector ${space.index}`);
	return space;
}

export function baseRent(space: Space): number {
	if (space.kind === "property") return space.rents[0];
	if (space.kind === "galaxy") return space.rentByOwnership[0];
	return 0;
}

export function tierName(tier: StructureTier): string {
	if (tier === 4) return "STARBASE";
	if (tier === 0) return "BASE SECTOR";
	return `${tier} OUTPOST${tier === 1 ? "" : "S"}`;
}

export function resolutionTitle(resolution: Resolution): string {
	if (resolution.kind === "purchase") return "ACQUIRE SECTOR";
	if (resolution.kind === "upgrade") return "LANDING UPGRADE";
	if (resolution.kind === "manage") return "SECTOR MANAGEMENT";
	if (resolution.kind === "liquidation") return "LIQUIDATION REQUIRED";
	if (resolution.kind === "card") return cardById(resolution.cardId).name.toUpperCase();
	if (resolution.kind === "takeover") return "HOSTILE TAKEOVER";
	if (resolution.kind === "auction") return "ORBITAL AUCTION";
	if (resolution.kind === "trade") return "DIRECT ASSET TRADE";
	return "MISSION ACCOMPLISHED";
}

export function resolutionDescription(
	resolution: Resolution,
	playerName: (id: number) => string,
	creditorName: (id: number | null) => string,
): string {
	if (resolution.kind === "purchase") {
		return `${playerName(resolution.playerId)} has landing rights at ${getSpace(resolution.space).name}.`;
	}
	if (resolution.kind === "upgrade" || resolution.kind === "manage") {
		return `${playerName(resolution.playerId)} docked at ${getSpace(resolution.space).name}.`;
	}
	if (resolution.kind === "liquidation") {
		return liquidationDescription(
			playerName(resolution.debtorId),
			creditorName(resolution.creditorId),
			resolution.amount,
		);
	}
	if (resolution.kind === "card") {
		return `${playerName(resolution.playerId)} drew ${cardById(resolution.cardId).name}. Acknowledge the dispatch to resolve it; Escape also acknowledges it.`;
	}
	if (resolution.kind === "takeover") {
		return `${playerName(resolution.playerId)} can acquire ${getSpace(resolution.space).name} from ${playerName(resolution.sellerId)} for ${resolution.price} CR, or pay normal rent. Escape declines the takeover.`;
	}
	if (resolution.kind === "auction") {
		const origin =
			resolution.reason === "unaffordable"
				? `${playerName(resolution.originPlayerId)} could not afford ${getSpace(resolution.space).name}`
				: `${playerName(resolution.originPlayerId)} passed on ${getSpace(resolution.space).name}`;
		return `${origin}. The Orbital Auction has started; ${playerName(resolution.currentBidderId)} must bid or drop. The passer is excluded.`;
	}
	if (resolution.kind === "trade") {
		return `${playerName(resolution.proposerId)} offered assets to ${playerName(resolution.recipientId)}. Review the proposal; Escape declines it.`;
	}
	return resolution.reason === "turn-limit"
		? `${playerName(resolution.winnerId)} leads the final Turn Limit standings.`
		: `${playerName(resolution.winnerId)} is the last active commander.`;
}

export function dismissRequest(
	resolution: Resolution | null,
): Exclude<ActionRequest, { type: "reset" }> | null {
	if (resolution?.kind === "purchase") return { type: "pass" };
	if (resolution?.kind === "upgrade" || resolution?.kind === "manage") return { type: "skip" };
	if (resolution?.kind === "card") return { type: "card" };
	if (resolution?.kind === "takeover") return { type: "takeover-decline" };
	if (resolution?.kind === "auction") return { type: "auction-drop" };
	if (resolution?.kind === "trade") return { type: "trade-decline" };
	return null;
}

export function victoryCrestLabel(reason: VictoryReason): string {
	return reason === "turn-limit" ? "TURN LIMIT · FINAL STANDINGS" : "LAST COMMANDER STANDING";
}

export function liquidationDescription(
	debtorName: string,
	creditorName: string,
	amount: number,
): string {
	return `${debtorName} owes ${amount} CR to ${creditorName}. Choose an available recovery action below.`;
}

export interface LiquidationRecovery extends EngineLiquidationRecovery {
	copy: string;
}

function liquidationRecoveryCopy(options: {
	hasAssets: boolean;
	canLiquidate: boolean;
	canPay: boolean;
	canUseThruster: boolean;
	canBankrupt: boolean;
}): string {
	const actions = [
		options.canLiquidate ? "liquidate assets" : null,
		options.canUseThruster ? "use Escape Thrusters" : null,
		options.canPay ? "pay the debt" : null,
		options.canBankrupt ? "declare bankruptcy" : null,
	].filter((action): action is string => action !== null);
	if (actions.length === 0) return "No recovery action is currently available.";
	if (actions.length === 1 && options.canBankrupt && !options.hasAssets) {
		return "No liquid assets remain and the debt is unaffordable. Declare bankruptcy to release your remaining sectors.";
	}
	const actionList =
		actions.length === 1
			? (actions[0] ?? "")
			: `${actions.slice(0, -1).join(", ")} or ${actions.at(-1) ?? ""}`;
	return `${options.hasAssets ? "" : "No liquid assets remain. "}Available recovery: ${actionList}.`;
}

export function liquidationRecovery(
	state: GameState,
	resolution: LiquidationResolution,
): LiquidationRecovery {
	const recovery = recoveryFor(state, resolution);
	return {
		...recovery,
		copy: liquidationRecoveryCopy({
			...recovery,
			hasAssets: recovery.assets.length > 0,
		}),
	};
}

export function liquidationBalanceLabel(
	debtorName: string,
	creditorName: string,
	credits: number,
): string {
	return `${credits.toLocaleString()} CR AVAILABLE · ${debtorName} · CREDITOR ${creditorName}`;
}
