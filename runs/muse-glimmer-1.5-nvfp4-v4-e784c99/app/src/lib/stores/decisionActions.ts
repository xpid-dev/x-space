import { playBlackHole, playBuild, playCredits } from "$lib/audio/sfx";
import { spaceAt } from "$lib/engine/board";
import {
	calculateRent,
	isPurchasable,
	mortgageValue,
	sellValue,
	tierName,
	upgradeCost,
} from "$lib/engine/economy";
import {
	acceptTakeover,
	acknowledgeCard,
	buildUpgrade,
	buyProperty,
	declareBankruptcy,
	declineTakeover,
	declineUpgrade,
	mortgage,
	passProperty,
	payBlackHoleEscape,
	sellUpgrade,
} from "$lib/engine/game";
import { BLACK_HOLE_FUEL_COST, type GameState, type Player } from "$lib/engine/types";
import { describeDebtSettled } from "./describe";

export {
	doAcceptTrade,
	doAuctionBid,
	doAuctionDrop,
	doAuctionQuickBid,
	doDeclineTrade,
	doProposeTrade,
} from "./decisionActionsOffers";

/**
 * Decision-phase transitions (buy/pass, upgrades, takeovers, liquidation).
 * Kept out of GameStore to respect the 450-LOC ratchet; every function goes
 * through the host's `blocked()` / `apply()` so AI-turn locking and
 * persistence stay in exactly one place.
 */
export interface DecisionHost {
	game: GameState | null;
	blocked(): boolean;
	apply(next: GameState): boolean;
	logLine(line: string): void;
	appendLog(line: string): void;
	commit(next: GameState): void;
	/** Re-kick the AI driver: a human auction action may hand the bid to an AI. */
	kickAi(): void;
}

function current(next: GameState): Player | undefined {
	return next.players[next.currentPlayerIndex];
}

function settledDebtLog(
	host: DecisionHost,
	next: GameState,
	pending: GameState["pendingAction"],
	player: Player,
): void {
	const line = describeDebtSettled(next, pending, player);
	if (line) host.logLine(line);
}

export function doAcknowledgeCard(host: DecisionHost): void {
	if (host.blocked() || !host.game) return;
	const next = acknowledgeCard(host.game);
	if (!host.apply(next)) return;
	const player = current(next);
	if (player && next.phase === "awaitingLiquidation") {
		host.logLine(
			`${player.name} faces liquidation — card debt of ${next.pendingAction?.kind === "liquidation" ? next.pendingAction.amount : 0} CR`,
		);
	}
}

export function doAcceptTakeover(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const pending = host.game.pendingAction;
	const next = acceptTakeover(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	const owner =
		pending?.kind === "takeover" ? next.players.find((p) => p.id === pending.ownerId) : undefined;
	if (player && owner) {
		const space = spaceAt(spaceIndex);
		host.logLine(
			`${player.name} seized ${space.name} from ${owner.name} for ${space.kind === "property" ? 2 * space.price : 0} CR`,
		);
	}
}

export function doDeclineTakeover(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const next = declineTakeover(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	if (player)
		host.logLine(
			`${player.name} declined the takeover of ${spaceAt(spaceIndex).name} — no rent charged`,
		);
}

export function doPayFuel(host: DecisionHost): void {
	if (host.blocked() || !host.game) return;
	const next = payBlackHoleEscape(host.game);
	if (next === host.game) return;
	host.commit(next);
	playBlackHole();
	const player = current(next);
	if (player)
		host.logLine(
			`${player.name} burned ${BLACK_HOLE_FUEL_COST} CR thruster fuel — free from the Black Hole`,
		);
}

export function doBuy(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const next = buyProperty(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	const space = spaceAt(spaceIndex);
	if (player && isPurchasable(space)) {
		playCredits();
		host.appendLog(`${player.name} secured ${space.name} for ${space.price} CR`);
	}
}

export function doPass(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const next = passProperty(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	if (player)
		host.appendLog(
			next.phase === "awaitingAuction"
				? `${player.name} passed on ${spaceAt(spaceIndex).name} — Orbital Auction opened`
				: `${player.name} passed on ${spaceAt(spaceIndex).name}`,
		);
	host.kickAi();
}

export function doBuild(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const before = host.game.ownership[spaceIndex]?.upgradeLevel ?? 0;
	const next = buildUpgrade(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	const level = next.ownership[spaceIndex]?.upgradeLevel ?? before + 1;
	if (player) {
		playBuild();
		host.logLine(
			`${player.name} built ${tierName(level)} at ${spaceAt(spaceIndex).name} · ${upgradeCost(spaceIndex)} CR · rent ${calculateRent(next, spaceIndex)} CR`,
		);
	}
}

export function doDecline(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const next = declineUpgrade(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	if (player) host.appendLog(`${player.name} declined upgrade at ${spaceAt(spaceIndex).name}`);
}

export function doSell(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const pending = host.game.pendingAction;
	const next = sellUpgrade(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	const level = next.ownership[spaceIndex]?.upgradeLevel ?? 0;
	if (player) {
		host.logLine(
			`${player.name} sold ${tierName(level + 1)} at ${spaceAt(spaceIndex).name} for ${sellValue(spaceIndex)} CR`,
		);
		settledDebtLog(host, next, pending, player);
	}
}

export function doMortgage(host: DecisionHost, spaceIndex: number): void {
	if (host.blocked() || !host.game) return;
	const pending = host.game.pendingAction;
	const next = mortgage(host.game, spaceIndex);
	if (!host.apply(next)) return;
	const player = current(next);
	if (player) {
		host.logLine(
			`${player.name} mortgaged ${spaceAt(spaceIndex).name} for ${mortgageValue(spaceIndex)} CR`,
		);
		settledDebtLog(host, next, pending, player);
	}
}

export function doBankrupt(host: DecisionHost): void {
	if (host.blocked() || !host.game) return;
	const pending = host.game.pendingAction;
	const next = declareBankruptcy(host.game);
	if (!host.apply(next)) return;
	const player = current(next);
	if (player && pending?.kind === "liquidation") {
		const creditor = pending.creditorId
			? next.players.find((p) => p.id === pending.creditorId)
			: undefined;
		host.logLine(
			`${player.name} declared bankruptcy — assets released${creditor ? `, remaining credits to ${creditor.name}` : ""}`,
		);
		const winner = next.winnerId ? next.players.find((p) => p.id === next.winnerId) : undefined;
		if (next.phase === "gameOver" && winner)
			host.logLine(`Mission complete — ${winner.name} is the last commander standing`);
	}
}
