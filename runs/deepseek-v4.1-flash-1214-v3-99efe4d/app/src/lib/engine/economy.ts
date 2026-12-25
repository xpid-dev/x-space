import { startAuction } from "./auction";
import { getSpace } from "./board";
import { beginCardDraw } from "./cards";
import {
	getPlayerById,
	isOwnableSpace,
	ownedGalaxiesCount,
	ownsPair,
	rentForSpace,
	upgradeBlockReason,
	upgradeCost,
} from "./economyPricing";
import { HOSTILE_TAKEOVER_MULTIPLIER } from "./modifiers";
import type { GameEvent, GameState, Ownership, Player, Space, UpgradeLevel } from "./types";

export {
	baseRentForSpace,
	createEmptyOwnership,
	galaxyRent,
	getOwnership,
	getPlayerById,
	isOwnableSpace,
	MAX_OUTPOST_LEVEL,
	mortgageValue,
	ownedGalaxiesCount,
	ownsPair,
	propertyRent,
	rentForSpace,
	STARBASE_LEVEL,
	SYSTEM_BONUS_MULTIPLIER,
	type UpgradeBlockReason,
	upgradeBlockReason,
	upgradeCost,
	upgradeSellValue,
} from "./economyPricing";

function canOfferTakeover(
	state: GameState,
	player: Player,
	space: Space,
	entry: Ownership,
	skipTakeover: boolean,
): boolean {
	if (skipTakeover || !state.modifiers.hostileTakeover || space.kind !== "property") {
		return false;
	}
	if (entry.ownerId === player.id || entry.level !== 0 || entry.mortgaged) {
		return false;
	}
	return player.credits >= space.price * HOSTILE_TAKEOVER_MULTIPLIER;
}

function eventForLanding(
	state: GameState,
	player: Player,
	spaceIndex: number,
	space: Space,
	skipTakeover: boolean,
): { players: readonly Player[]; event: GameEvent | null; phase: GameState["phase"] } | null {
	if (!isOwnableSpace(space)) {
		return null;
	}
	const entry = state.ownership[spaceIndex] ?? null;

	if (!entry) {
		if (player.credits >= space.price) {
			return { players: state.players, event: null, phase: "buy-decision" };
		}
		return { players: state.players, event: null, phase: "awaiting-end-turn" };
	}

	if (entry.ownerId === player.id) {
		if (space.kind === "property" && upgradeBlockReason(state, spaceIndex, player.id) === null) {
			return { players: state.players, event: null, phase: "upgrade-decision" };
		}
		return { players: state.players, event: null, phase: "awaiting-end-turn" };
	}

	if (canOfferTakeover(state, player, space, entry, skipTakeover)) {
		return { players: state.players, event: null, phase: "takeover-decision" };
	}

	const amount = rentForSpace(state, spaceIndex);
	if (amount <= 0) {
		return { players: state.players, event: null, phase: "awaiting-end-turn" };
	}
	if (player.credits < amount) {
		return {
			players: state.players,
			event: {
				type: "debt",
				playerId: player.id,
				amount,
				reason: "rent",
				creditorId: entry.ownerId,
			},
			phase: "liquidation",
		};
	}

	let ownerCredited = false;
	const players = state.players.map((candidate) => {
		if (candidate.id === player.id) {
			return { ...candidate, credits: candidate.credits - amount };
		}
		if (candidate.id === entry.ownerId) {
			ownerCredited = true;
			return { ...candidate, credits: candidate.credits + amount };
		}
		return candidate;
	});
	const safePlayers = ownerCredited
		? players
		: state.players.map((candidate) =>
				candidate.id === player.id
					? { ...candidate, credits: candidate.credits - amount }
					: candidate,
			);
	const systemBonus = space.kind === "property" && ownsPair(state, entry.ownerId, space.colorGroup);
	const galaxyCount = space.kind === "galaxy" ? ownedGalaxiesCount(state, entry.ownerId) : null;

	return {
		players: safePlayers,
		event: {
			type: "rent",
			payerId: player.id,
			ownerId: entry.ownerId,
			spaceIndex,
			amount,
			systemBonus,
			galaxyCount,
		},
		phase: "awaiting-end-turn",
	};
}

/**
 * Resolves the economic landing effect after movement has already settled the
 * player onto `spaceIndex`. Sets the resulting phase, prompt, debt, or rent
 * transfer (and emits a structured `lastEvent` for the activity log).
 */
export interface LandingOptions {
	rng?: () => number;
	skipTakeover?: boolean;
}

export function resolveLandingEconomy(
	state: GameState,
	playerId: number,
	spaceIndex: number,
	options: LandingOptions = {},
): GameState {
	const player = getPlayerById(state, playerId);
	const space = getSpace(spaceIndex);
	if (!player) {
		return { ...state, phase: "awaiting-end-turn", pendingPrompt: null, lastEvent: null };
	}
	if (space.kind === "card") {
		return beginCardDraw(state, playerId, space.deck, options.rng);
	}
	if (isOwnableSpace(space) && !state.ownership[spaceIndex] && player.credits < space.price) {
		return startAuction(state, spaceIndex, playerId);
	}
	const outcome = eventForLanding(state, player, spaceIndex, space, options.skipTakeover === true);
	if (!outcome) {
		return { ...state, phase: "awaiting-end-turn", pendingPrompt: null, lastEvent: null };
	}
	if (
		outcome.phase === "buy-decision" ||
		outcome.phase === "upgrade-decision" ||
		outcome.phase === "takeover-decision"
	) {
		return {
			...state,
			phase: outcome.phase,
			pendingPrompt: { spaceIndex, playerId },
			lastEvent: null,
		};
	}
	if (outcome.phase === "liquidation" && outcome.event?.type === "debt") {
		return {
			...state,
			phase: "liquidation",
			pendingPrompt: null,
			debt: {
				amount: outcome.event.amount,
				creditorId: outcome.event.creditorId,
				reason: outcome.event.reason,
			},
			lastEvent: outcome.event,
		};
	}
	return {
		...state,
		players: outcome.players,
		phase: outcome.phase,
		pendingPrompt: null,
		lastEvent: outcome.event,
	};
}

export function resolveTakeover(state: GameState, accept: boolean): GameState {
	if (state.phase !== "takeover-decision" || !state.pendingPrompt) {
		return state;
	}
	const { spaceIndex, playerId } = state.pendingPrompt;
	const current = state.players[state.currentPlayerIndex];
	if (!current || current.id !== playerId) {
		return state;
	}
	const space = getSpace(spaceIndex);
	const entry = state.ownership[spaceIndex] ?? null;
	const fallback = () => resolveLandingEconomy(state, playerId, spaceIndex, { skipTakeover: true });
	if (
		space.kind !== "property" ||
		!entry ||
		entry.ownerId === playerId ||
		entry.level !== 0 ||
		entry.mortgaged
	) {
		return fallback();
	}
	const price = space.price * HOSTILE_TAKEOVER_MULTIPLIER;
	if (!accept || current.credits < price) {
		return fallback();
	}
	const ownership = state.ownership.map((candidate, index) =>
		index === spaceIndex ? { ownerId: playerId, level: 0 as const, mortgaged: false } : candidate,
	);
	const players = state.players.map((candidate) => {
		if (candidate.id === playerId) {
			return { ...candidate, credits: candidate.credits - price };
		}
		if (candidate.id === entry.ownerId) {
			return { ...candidate, credits: candidate.credits + price };
		}
		return candidate;
	});
	return {
		...state,
		players,
		ownership,
		phase: "awaiting-end-turn",
		pendingPrompt: null,
		lastEvent: {
			type: "takeover",
			playerId,
			sellerId: entry.ownerId,
			spaceIndex,
			price,
		},
	};
}

export function buyProperty(state: GameState, buy: boolean): GameState {
	if (state.phase !== "buy-decision" || !state.pendingPrompt) {
		return state;
	}
	const { spaceIndex, playerId } = state.pendingPrompt;
	const current = state.players[state.currentPlayerIndex];
	if (!current || current.id !== playerId) {
		return state;
	}
	const space = getSpace(spaceIndex);
	if (!isOwnableSpace(space) || state.ownership[spaceIndex]) {
		return state;
	}
	if (!buy) {
		return startAuction(state, spaceIndex, playerId);
	}
	if (current.credits < space.price) {
		return state;
	}
	const ownership = state.ownership.map((entry, index) =>
		index === spaceIndex ? { ownerId: playerId, level: 0 as const, mortgaged: false } : entry,
	);
	const players = state.players.map((candidate) =>
		candidate.id === playerId
			? { ...candidate, credits: candidate.credits - space.price }
			: candidate,
	);
	return {
		...state,
		players,
		ownership,
		phase: "awaiting-end-turn",
		pendingPrompt: null,
		lastEvent: { type: "buy", playerId, spaceIndex, price: space.price },
	};
}

export function upgradeProperty(state: GameState, build: boolean): GameState {
	if (state.phase !== "upgrade-decision" || !state.pendingPrompt) {
		return state;
	}
	const { spaceIndex, playerId } = state.pendingPrompt;
	const current = state.players[state.currentPlayerIndex];
	if (!current || current.id !== playerId) {
		return state;
	}
	if (!build) {
		return { ...state, phase: "awaiting-end-turn", pendingPrompt: null, lastEvent: null };
	}
	const space = getSpace(spaceIndex);
	if (space.kind !== "property") {
		return state;
	}
	if (upgradeBlockReason(state, spaceIndex, playerId) !== null) {
		return state;
	}
	const entry = state.ownership[spaceIndex];
	if (!entry) {
		return state;
	}
	const cost = upgradeCost(space);
	const nextLevel = (entry.level + 1) as UpgradeLevel;
	const ownership = state.ownership.map((candidate, index) =>
		index === spaceIndex ? { ...entry, level: nextLevel } : candidate,
	);
	const players = state.players.map((candidate) =>
		candidate.id === playerId ? { ...candidate, credits: candidate.credits - cost } : candidate,
	);
	const nextState: GameState = {
		...state,
		players,
		ownership,
		lastEvent: { type: "upgrade", playerId, spaceIndex, level: nextLevel, cost },
	};
	const canBuildAgain = upgradeBlockReason(nextState, spaceIndex, playerId) === null;
	if (canBuildAgain) {
		return { ...nextState, phase: "upgrade-decision", pendingPrompt: state.pendingPrompt };
	}
	return { ...nextState, phase: "awaiting-end-turn", pendingPrompt: null };
}
