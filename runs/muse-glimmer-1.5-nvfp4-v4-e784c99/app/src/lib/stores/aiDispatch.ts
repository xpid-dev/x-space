import type { AiAction } from "$lib/engine/ai";
import type { GameState } from "$lib/engine/types";

/**
 * Map one pure AI intent onto the host store's existing transitions.
 * The host wraps the call in its `aiDispatching` flag so `blocked()` admits
 * exactly this dispatch (and no human input) during an AI turn. Returns true
 * when the game state reference changed.
 */
export interface AiDispatchHost {
	game: GameState | null;
	roll(): void;
	payFuel(): void;
	acknowledgeCard(): void;
	endTurn(): void;
	buy(spaceIndex: number): void;
	pass(spaceIndex: number): void;
	build(spaceIndex: number): void;
	decline(spaceIndex: number): void;
	acceptTakeover(spaceIndex: number): void;
	declineTakeover(spaceIndex: number): void;
	sell(spaceIndex: number): void;
	mortgageProperty(spaceIndex: number): void;
	bankrupt(): void;
	auctionBid(amount: number): void;
	auctionDrop(): void;
}

export function dispatchAi(host: AiDispatchHost, action: AiAction): boolean {
	const before = host.game;
	switch (action.kind) {
		case "roll":
			host.roll();
			break;
		case "payFuel":
			host.payFuel();
			break;
		case "acknowledgeCard":
			host.acknowledgeCard();
			break;
		case "endTurn":
			host.endTurn();
			break;
		case "buy":
			host.buy(action.spaceIndex);
			break;
		case "pass":
			host.pass(action.spaceIndex);
			break;
		case "build":
			host.build(action.spaceIndex);
			break;
		case "declineUpgrade":
			host.decline(action.spaceIndex);
			break;
		case "acceptTakeover":
			host.acceptTakeover(action.spaceIndex);
			break;
		case "declineTakeover":
			host.declineTakeover(action.spaceIndex);
			break;
		case "liquidate": {
			const level = host.game?.ownership[action.spaceIndex]?.upgradeLevel ?? 0;
			if (level > 0) host.sell(action.spaceIndex);
			else host.mortgageProperty(action.spaceIndex);
			break;
		}
		case "declareBankruptcy":
			host.bankrupt();
			break;
		case "auctionBid":
			host.auctionBid(action.amount);
			break;
		case "auctionDrop":
			host.auctionDrop();
			break;
	}
	return host.game !== before;
}
