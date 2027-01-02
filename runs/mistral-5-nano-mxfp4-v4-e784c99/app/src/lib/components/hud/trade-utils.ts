import { getSpace } from "$lib/engine/board";
import { cardById } from "$lib/engine/cards";
import type { GameState, TradeAsset } from "$lib/engine/types";

/** Validate the raw number inputs before they are sanitized into an offer. */
export function creditEntryError(...values: unknown[]): string | null {
	return values.every(
		(value) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0,
	)
		? null
		: "Credits must be non-negative safe integers";
}

export function tradeAssetLabel(asset: TradeAsset): string {
	if (asset.kind === "credits") return `${asset.amount.toLocaleString()} CR`;
	if (asset.kind === "sector") return getSpace(asset.space).name;
	return cardById(asset.cardId).name;
}

export function tradeAssetDetail(asset: TradeAsset, game: GameState): string {
	if (asset.kind === "credits") return "LIQUID CREDITS";
	if (asset.kind === "card") return "KEPT ESCAPE THRUSTER";
	const holding = game.holdings[asset.space];
	if (holding.status !== "owned") return "SECTOR";
	return holding.mortgaged ? "MORTGAGED · TIER 0" : "TIER 0 · UNUPGRADED";
}
