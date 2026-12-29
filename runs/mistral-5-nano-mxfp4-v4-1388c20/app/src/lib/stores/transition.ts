import type { GameState } from "$lib/engine/types";

export type TransitionAction =
	| "start"
	| "roll"
	| "end-turn"
	| "fuel"
	| "thrusters"
	| "card"
	| "buy"
	| "pass"
	| "takeover"
	| "pass-takeover"
	| "build"
	| "skip-upgrade"
	| "cancel-upgrade"
	| "sell"
	| "mortgage"
	| "pay-debt"
	| "bankrupt"
	| "auction-bid"
	| "auction-drop"
	| "trade-propose"
	| "trade-accept"
	| "trade-decline";

export interface ControllerTransition {
	readonly previous: GameState | null;
	readonly next: GameState;
	readonly action: TransitionAction;
}

export type TransitionListener = (transition: ControllerTransition) => void;
