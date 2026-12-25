import { activeActorId } from "./actor";
import { dropBidder, nextAuctionMinimum, placeBid } from "./auction";
import { getSpace } from "./board";
import { resolveCard } from "./cardResolution";
import { getCard } from "./cards";
import { buyProperty, resolveTakeover, upgradeProperty } from "./economy";
import {
	BLACK_HOLE_FUEL_COST,
	createGame,
	endTurn,
	resolveBlackHole,
	rollDiceAndMove,
} from "./game";
import { declareBankruptcy, mortgageProperty, sellUpgrade } from "./liquidation";
import { mergeModifiers } from "./modifiers";
import { createSeededRng } from "./rng";
import { emptyTradeOffer, proposeTrade, respondTrade } from "./trade";
import type { GameModifiers, GameState, Player, TradeOffer } from "./types";

export interface SimulationResult {
	seed: number;
	playerCount: 2 | 3 | 4;
	winnerId: number | null;
	victoryReason: GameState["victoryReason"];
	finalCredits: number[];
	rounds: number;
	turns: number;
	transitions: number;
	trades: number;
	auctions: number;
}

/** Test-only backstop; exceeding it fails loudly instead of ending a match. */
export const SIMULATION_TRANSITION_LIMIT = 200_000;

export interface SimulationOptions {
	/** Optional Fast-Pace Modifiers; omitted/partial values default all OFF. */
	modifiers?: Partial<GameModifiers>;
}

function liquidationAction(state: GameState, rng: () => number): GameState {
	const debtor = state.players[state.currentPlayerIndex];
	if (!debtor) {
		throw new Error("Simulation: liquidation without a debtor");
	}
	for (let index = 0; index < state.ownership.length; index += 1) {
		const entry = state.ownership[index];
		if (!entry || entry.ownerId !== debtor.id || entry.mortgaged) continue;
		const space = getSpace(index);
		if (space.kind === "property" && entry.level > 0) {
			return sellUpgrade(state, index, rng);
		}
	}
	for (let index = 0; index < state.ownership.length; index += 1) {
		const entry = state.ownership[index];
		if (!entry || entry.ownerId !== debtor.id || entry.mortgaged) continue;
		const space = getSpace(index);
		if (space.kind === "galaxy" || (space.kind === "property" && entry.level === 0)) {
			return mortgageProperty(state, index, rng);
		}
	}
	return declareBankruptcy(state);
}

function blackHoleAction(state: GameState): "pay" | "stay" | "thruster" {
	const player = state.players[state.currentPlayerIndex];
	if (!player) return "stay";
	if (player.heldThrusters.length > 0) return "thruster";
	return player.credits >= BLACK_HOLE_FUEL_COST ? "pay" : "stay";
}

function standardAuctionStep(state: GameState): GameState {
	const auction = state.pendingAuction;
	if (!auction) return state;
	const actor = state.players[activeActorId(state)];
	if (!actor) return dropBidder(state);
	const space = getSpace(auction.spaceIndex);
	if (space.kind !== "property" && space.kind !== "galaxy") return dropBidder(state);
	const minimum = nextAuctionMinimum(auction, space.price);
	if (minimum <= actor.credits && minimum <= space.price) {
		return placeBid(state, minimum);
	}
	return dropBidder(state);
}

function standardTradeStep(state: GameState): GameState {
	const accepted = respondTrade(state, true);
	return accepted === state ? respondTrade(state, false) : accepted;
}

function nextSolventPlayer(state: GameState, proposer: Player): Player | null {
	const count = state.players.length;
	for (let offset = 1; offset < count; offset += 1) {
		const candidate = state.players[(proposer.id + offset) % count];
		if (candidate && candidate.id !== proposer.id && candidate.active && !candidate.bankrupt) {
			return candidate;
		}
	}
	return null;
}

/**
 * Deterministic simulation-only trade generator. Opens at most one proposal
 * per turn (guarded by the last trade event) so bots always progress.
 */
export function proposeSimulationTrade(state: GameState): GameState | null {
	if (state.phase !== "awaiting-roll" || state.pendingTrade || state.pendingAuction) return null;
	if (state.lastEvent?.type === "trade" || state.lastEvent?.type === "trade-declined") return null;
	if ((state.round + state.currentPlayerIndex) % 3 !== 0) return null;
	const proposer = state.players[state.currentPlayerIndex];
	if (!proposer?.active || proposer.bankrupt) return null;
	const recipient = nextSolventPlayer(state, proposer);
	if (!recipient) return null;
	const offer: TradeOffer = emptyTradeOffer();
	const held = proposer.heldThrusters[0];
	if (held) {
		offer.thrusterIdsFromProposer = [held];
	} else {
		const owned = state.ownership.findIndex(
			(entry, index) =>
				entry?.ownerId === proposer.id &&
				entry.level === 0 &&
				(getSpace(index).kind === "property" || getSpace(index).kind === "galaxy"),
		);
		if (owned >= 0) {
			const space = getSpace(owned);
			const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
			offer.spacesFromProposer = [owned];
			offer.creditsFromRecipient = Math.min(recipient.credits, Math.max(1, Math.floor(price / 2)));
		} else {
			const theirs = state.ownership.findIndex(
				(entry, index) =>
					entry?.ownerId === recipient.id &&
					entry.level === 0 &&
					(getSpace(index).kind === "property" || getSpace(index).kind === "galaxy"),
			);
			if (theirs >= 0) {
				const space = getSpace(theirs);
				const price = space.kind === "property" || space.kind === "galaxy" ? space.price : 0;
				const credits = Math.ceil(price * 1.35);
				if (proposer.credits < credits) return null;
				offer.spacesFromRecipient = [theirs];
				offer.creditsFromProposer = credits;
			} else if (proposer.credits >= 25) {
				offer.creditsFromProposer = 25;
			} else {
				return null;
			}
		}
	}
	const next = proposeTrade(state, proposer.id, recipient.id, offer);
	return next === state ? null : next;
}

function cardChoice(state: GameState): "acknowledge" | "keep" {
	const pending = state.pendingCard;
	if (!pending) return "acknowledge";
	return getCard(pending.cardId)?.effect.kind === "thruster" ? "keep" : "acknowledge";
}

/**
 * Baseline deterministic bot used by the original balance simulation and by
 * non-AI (Human) seats in mixed Human-vs-AI simulations.
 */
export function stepStandardBot(state: GameState, rng: () => number): GameState {
	switch (state.phase) {
		case "awaiting-roll":
			return rollDiceAndMove(state, { rng });
		case "black-hole-choice":
			return resolveBlackHole(state, blackHoleAction(state), rng);
		case "buy-decision":
			return buyProperty(state, true);
		case "upgrade-decision":
			return upgradeProperty(state, true);
		case "takeover-decision":
			return resolveTakeover(state, true);
		case "auction":
			return standardAuctionStep(state);
		case "trade-review":
			return standardTradeStep(state);
		case "card-draw":
			return resolveCard(state, cardChoice(state), rng);
		case "liquidation":
			return liquidationAction(state, rng);
		case "awaiting-end-turn":
			return endTurn(state);
		case "game-over":
			return state;
	}
}

/**
 * Deterministic headless standard-rules match (all optional modifiers OFF).
 * The bot handles every engine phase and passes the seeded RNG through all
 * stochastic paths (dice, deck shuffles, fuel-debt launches after liquidation).
 */
export function simulateMatch(
	seed: number,
	playerCount: 2 | 3 | 4,
	onState?: (state: GameState) => void,
	options: SimulationOptions = {},
): SimulationResult {
	const rng = createSeededRng(seed);
	const modifiers = mergeModifiers(options.modifiers);
	let state = createGame(playerCount, { rng, modifiers });
	let turns = 0;
	let transitions = 0;
	let trades = 0;
	let auctions = 0;

	onState?.(state);
	while (state.phase !== "game-over") {
		if (transitions >= SIMULATION_TRANSITION_LIMIT) {
			throw new Error(
				`Simulation exceeded ${SIMULATION_TRANSITION_LIMIT} transitions (seed ${seed}, ${playerCount}p, round ${state.round}, phase ${state.phase})`,
			);
		}
		const previous = state;
		const next = proposeSimulationTrade(state) ?? stepStandardBot(state, rng);
		if (next === state) {
			throw new Error(
				`Simulation made no progress (seed ${seed}, ${playerCount}p, round ${state.round}, phase ${state.phase})`,
			);
		}
		const eliminated =
			next.players.filter((player) => player.bankrupt).length >
			previous.players.filter((player) => player.bankrupt).length;
		if (previous.phase === "awaiting-end-turn" || eliminated) turns += 1;
		if (next.lastEvent && next.lastEvent !== previous.lastEvent) {
			if (next.lastEvent.type === "trade") trades += 1;
			if (next.lastEvent.type === "auction-win") auctions += 1;
		}
		state = next;
		transitions += 1;
		onState?.(state);
	}

	return {
		seed,
		playerCount,
		winnerId: state.winnerId,
		victoryReason: state.victoryReason,
		finalCredits: state.players.map((player) => player.credits),
		rounds: state.round,
		turns,
		transitions,
		trades,
		auctions,
	};
}
