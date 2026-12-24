import type { CardId, DeckKind, GameState, UpgradeLevel } from "./types";

/**
 * Economy event vocabulary — the discriminated union every transition emits.
 * Split out of `types.ts` so the event stream (a view/log concern) stays
 * separate from the match state it describes. Pure TypeScript: the events are
 * deliberately NOT stored on `GameState`, keeping state persistence-safe.
 */
export type GameEvent =
	| {
			readonly kind: "bought";
			readonly playerId: number;
			readonly spaceIndex: number;
			readonly price: number;
	  }
	| { readonly kind: "passed"; readonly playerId: number; readonly spaceIndex: number }
	| {
			readonly kind: "rent-paid";
			readonly playerId: number;
			readonly ownerId: number;
			readonly spaceIndex: number;
			readonly amount: number;
	  }
	| {
			readonly kind: "rent-debt";
			readonly playerId: number;
			readonly ownerId: number;
			readonly spaceIndex: number;
			readonly amount: number;
	  }
	| {
			readonly kind: "debt-settled";
			readonly playerId: number;
			readonly creditorId: number | null;
			readonly amount: number;
	  }
	| {
			readonly kind: "upgrade-built";
			readonly playerId: number;
			readonly spaceIndex: number;
			readonly level: UpgradeLevel;
			readonly cost: number;
	  }
	| {
			readonly kind: "upgrade-sold";
			readonly playerId: number;
			readonly spaceIndex: number;
			readonly refund: number;
	  }
	| {
			readonly kind: "mortgaged";
			readonly playerId: number;
			readonly spaceIndex: number;
			readonly value: number;
	  }
	| {
			readonly kind: "bankrupt";
			readonly playerId: number;
			readonly creditorId: number | null;
			readonly credits: number;
	  }
	| {
			readonly kind: "card-drawn";
			readonly playerId: number;
			readonly deck: DeckKind;
			readonly cardId: CardId;
	  }
	| {
			readonly kind: "card-effect";
			readonly playerId: number;
			readonly cardId: CardId;
			/** Credits moved toward the drawer (negative = paid out). */
			readonly amount: number;
	  }
	| {
			readonly kind: "thruster-used";
			readonly playerId: number;
			readonly spaceIndex: number;
	  }
	| {
			readonly kind: "takeover";
			readonly playerId: number;
			readonly ownerId: number;
			readonly spaceIndex: number;
			readonly price: number;
	  }
	| { readonly kind: "round-limit"; readonly round: number }
	| { readonly kind: "victory"; readonly winnerId: number }
	| {
			readonly kind: "auction-opened";
			readonly playerId: number;
			readonly spaceIndex: number;
			readonly minBid: number;
			/** The space's true list price — the log must never re-derive it from minBid. */
			readonly listPrice: number;
	  }
	| {
			readonly kind: "auction-cancelled";
			readonly playerId: number;
			readonly spaceIndex: number;
	  }
	| {
			readonly kind: "auction-bid";
			readonly playerId: number;
			readonly spaceIndex: number;
			readonly amount: number;
	  }
	| {
			readonly kind: "auction-dropped";
			readonly playerId: number;
			readonly spaceIndex: number;
	  }
	| {
			readonly kind: "auction-won";
			readonly playerId: number;
			readonly spaceIndex: number;
			readonly amount: number;
	  }
	| { readonly kind: "auction-closed-unowned"; readonly spaceIndex: number }
	| {
			readonly kind: "trade-proposed";
			readonly proposerId: number;
			readonly recipientId: number;
	  }
	| {
			readonly kind: "trade-executed";
			readonly proposerId: number;
			readonly recipientId: number;
			readonly creditsA: number;
			readonly creditsB: number;
			readonly spacesA: readonly number[];
			readonly spacesB: readonly number[];
			readonly thrusters: number;
	  }
	| {
			readonly kind: "trade-declined";
			readonly proposerId: number;
			readonly recipientId: number;
	  }
	| { readonly kind: "trade-withdrawn"; readonly proposerId: number };

/** Result of an economy transition: the settled state plus emitted events. */
export interface TransitionResult {
	readonly state: GameState;
	readonly events: readonly GameEvent[];
}
