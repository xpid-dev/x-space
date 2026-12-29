import { beginAuction } from "./auction";
import { cardById, createDecks } from "./cards";
import {
	assetAt,
	canDeclareBankruptcy,
	createAssets,
	isBuyableSpace,
	playerById,
	releaseAssets,
	spaceAt,
	takeoverPrice,
} from "./economy";
import { land, resolveRent } from "./landing";
import { dealQuickStart } from "./modifiers";
import { diceTotal, moveBy, resolveLanding } from "./movement";
import {
	AI_PROFILES,
	assertDice,
	BLACK_HOLE_MAX_TURNS,
	DEFAULT_MODIFIERS,
	EARTH_INDEX,
	FUEL_COST,
	hasDoubles,
	PLAYER_COLORS,
	PLAYER_COUNTS,
	PLAYER_ICONS,
	STARTING_CREDITS,
} from "./rules";
import { awaitingEnd } from "./state";
import { advanceTurn } from "./turn";
import type {
	CardId,
	Dice,
	GameOptions,
	GameState,
	Player,
	PlayerCount,
	PlayerSetup,
	RandomSource,
	SeatSetup,
	SpeedModifiers,
} from "./types";
import { assertGameState } from "./validation";

export {
	buildUpgrade,
	cancelUpgrade,
	mortgageProperty,
	payDebt,
	sellUpgrade,
	skipUpgrade,
} from "./assets";
export {
	beginAuction,
	bidAuction,
	dropAuction,
} from "./auction";
export { resolveCard, useEscapeThrusters } from "./card-actions";
export {
	calculateRent,
	canDeclareBankruptcy,
	canSettleDebt,
	canUpgrade,
	maximumLiquidationValue,
	ownedGalaxyCount,
	ownsColorPair,
	playerNetWorth,
} from "./economy";
export { EARTH_GRANT, FUEL_COST, STARTING_CREDITS } from "./rules";
export {
	acceptTrade,
	declineTrade,
	proposeTrade,
	shouldAcceptTrade,
	tradeSideEmpty,
	tradeValuation,
	validateTradeOffer,
} from "./trading";

function modifiersFrom(options: GameOptions): SpeedModifiers {
	const modifiers = { ...DEFAULT_MODIFIERS, ...options.modifiers };
	const canonicalKeys = Object.keys(DEFAULT_MODIFIERS);
	if (
		Object.keys(modifiers).some((key) => !canonicalKeys.includes(key)) ||
		canonicalKeys.some((key) => typeof modifiers[key as keyof typeof modifiers] !== "boolean")
	) {
		throw new RangeError("Speed modifiers must contain only canonical boolean values");
	}
	return modifiers;
}

export function normalizeSeatSetup(setup: PlayerSetup): SeatSetup {
	const controller = setup.controller ?? "human";
	if (controller === "human") {
		if (setup.aiProfile !== undefined)
			throw new RangeError("Human seats cannot have an AI profile");
		return { name: setup.name, color: setup.color, icon: setup.icon, controller };
	}
	if (controller === "ai") {
		const aiProfile = AI_PROFILES.find((profile) => profile === setup.aiProfile);
		if (!aiProfile) throw new RangeError("AI seats require a canonical strategy profile");
		return {
			name: setup.name,
			color: setup.color,
			icon: setup.icon,
			controller,
			aiProfile,
		};
	}
	throw new RangeError("Unknown seat controller");
}

export function createGame(playerCount: PlayerCount, options: GameOptions = {}): GameState {
	if (!PLAYER_COUNTS.some((count) => count === playerCount)) {
		throw new RangeError(`Player count must be one of ${PLAYER_COUNTS.join(", ")}`);
	}
	const random = options.random ?? (() => 0);
	const setups =
		options.players ??
		Array.from({ length: playerCount }, (_, id) => ({
			name: `Player ${id + 1}`,
			color: PLAYER_COLORS[id],
			icon: PLAYER_ICONS[id],
		}));
	if (setups.length !== playerCount) throw new RangeError("Player setup count does not match");
	const players: Player[] = setups.map((setup, id): Player => {
		const seat = normalizeSeatSetup(setup);
		const name = seat.name.trim();
		if (!name) throw new RangeError("Player names cannot be blank");
		if (!PLAYER_COLORS.some((color) => color === seat.color)) {
			throw new RangeError("Unknown player color");
		}
		if (!PLAYER_ICONS.some((icon) => icon === seat.icon)) {
			throw new RangeError("Unknown player icon");
		}
		const seatMetadata =
			seat.controller === "ai"
				? ({ controller: "ai", aiProfile: seat.aiProfile } as const)
				: ({ controller: "human" } as const);
		return {
			id,
			...seatMetadata,
			name,
			color: seat.color,
			icon: seat.icon,
			credits: STARTING_CREDITS,
			position: EARTH_INDEX,
			inBlackHole: false,
			blackHoleTurns: 0,
			bankrupt: false,
			heldCards: [],
		};
	});
	const state: GameState = {
		players,
		currentPlayerIndex: 0,
		phase: { status: "awaiting-roll" },
		assets: createAssets(),
		decks: createDecks(random),
		modifiers: modifiersFrom(options),
		round: 0,
	};
	return dealQuickStart(state, random);
}

export function rollDiceAndMove(
	state: GameState,
	dice: Dice,
	random: RandomSource = () => 0,
	preferredCard?: CardId,
): GameState {
	assertGameState(state);
	assertDice(dice);
	if (state.phase.status !== "awaiting-roll") {
		throw new Error(`Cannot roll during ${state.phase.status}`);
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const total = diceTotal(dice);
	if (!player.inBlackHole) {
		return land(state, resolveLanding(moveBy(player, total)), dice, { random, preferredCard });
	}
	if (hasDoubles(dice)) {
		const escaped = { ...player, inBlackHole: false, blackHoleTurns: 0 };
		return land(state, resolveLanding(moveBy(escaped, total)), dice, { random, preferredCard });
	}
	const failedTurns = Math.min(BLACK_HOLE_MAX_TURNS, player.blackHoleTurns + 1);
	if (failedTurns < BLACK_HOLE_MAX_TURNS) {
		return {
			...state,
			players: state.players.map((candidate) =>
				candidate.id === player.id ? { ...candidate, blackHoleTurns: failedTurns } : candidate,
			),
			phase: { status: "black-hole-payment", dice },
		};
	}
	if (player.heldCards.includes("escape-thrusters")) {
		return {
			...state,
			players: state.players.map((candidate) =>
				candidate.id === player.id ? { ...candidate, blackHoleTurns: failedTurns } : candidate,
			),
			phase: { status: "black-hole-payment", dice },
		};
	}
	if (player.credits >= FUEL_COST) {
		const paid = {
			...player,
			credits: player.credits - FUEL_COST,
			inBlackHole: false,
			blackHoleTurns: 0,
		};
		return land(state, resolveLanding(moveBy(paid, total)), dice, { random, preferredCard });
	}
	return {
		...state,
		players: state.players.map((candidate) =>
			candidate.id === player.id ? { ...candidate, blackHoleTurns: failedTurns } : candidate,
		),
		phase: { status: "awaiting-end", dice, outcome: "auto-pay-failed" },
	};
}

export function payFuelAndEscape(
	state: GameState,
	random: RandomSource = () => 0,
	preferredCard?: CardId,
): GameState {
	assertGameState(state);
	if (state.phase.status !== "black-hole-payment") {
		throw new Error("Fuel can only be paid during the Black Hole payment phase");
	}
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	if (player.credits < FUEL_COST) throw new Error("Insufficient credits for Black Hole fuel");
	const paid = {
		...player,
		credits: player.credits - FUEL_COST,
		inBlackHole: false,
		blackHoleTurns: 0,
	};
	return land(
		{ ...state, phase: { status: "awaiting-roll" } },
		resolveLanding(moveBy(paid, diceTotal(state.phase.dice))),
		state.phase.dice,
		{ random, preferredCard },
	);
}

export function endTurn(state: GameState): GameState {
	assertGameState(state);
	switch (state.phase.status) {
		case "awaiting-roll":
			throw new Error("Roll the dice before ending the turn");
		case "awaiting-end":
			return advanceTurn(state);
		case "black-hole-payment":
			if (state.players[state.currentPlayerIndex]?.blackHoleTurns === BLACK_HOLE_MAX_TURNS) {
				throw new Error("The final failed trapped roll requires fuel or Escape Thrusters");
			}
			return advanceTurn(state);
		case "auction":
			throw new Error("Resolve the orbital auction before ending the turn");
		case "trade":
			throw new Error("Resolve the trade offer before ending the turn");
		case "purchase":
			throw new Error("Buy or pass on the property before ending the turn");
		case "upgrade":
			throw new Error("Build or skip the upgrade before ending the turn");
		case "card":
			throw new Error("Resolve the drawn card before ending the turn");
		case "takeover":
			throw new Error("Buy or pass on the takeover before ending the turn");
		case "liquidation":
			throw new Error("Settle the debt or declare bankruptcy before ending the turn");
		case "victory":
			throw new Error("The match is already over");
		default:
			throw new RangeError("Unknown turn phase");
	}
}

export function buyProperty(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "purchase") throw new Error("No purchase is pending");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const space = spaceAt(state.phase.spaceIndex);
	if (!isBuyableSpace(space)) throw new RangeError("Space is not buyable");
	const asset = assetAt(state, space.index);
	if (asset.ownerId !== null) throw new Error("Property is already owned");
	if (player.credits < space.basePrice) throw new Error("Insufficient credits to purchase");
	const buyer = { ...player, credits: player.credits - space.basePrice };
	return awaitingEnd(
		{
			...state,
			players: state.players.map((candidate) => (candidate.id === buyer.id ? buyer : candidate)),
			assets: state.assets.map((candidate) =>
				candidate.spaceIndex === space.index
					? { ...candidate, ownerId: buyer.id, tier: 0, mortgaged: false }
					: candidate,
			),
		},
		state.phase.dice,
	);
}

export function passPurchase(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "purchase") throw new Error("No purchase is pending");
	return beginAuction(state, state.phase.dice, state.phase.spaceIndex);
}

export function buyTakeover(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "takeover") throw new Error("No takeover is pending");
	const phase = state.phase;
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const space = spaceAt(phase.spaceIndex);
	const asset = assetAt(state, phase.spaceIndex);
	if (space.kind !== "property" || asset.ownerId !== phase.sellerId || asset.tier !== 0) {
		throw new Error("Takeover is no longer available");
	}
	if (takeoverPrice(state, phase.spaceIndex) !== phase.price)
		throw new Error("Takeover price changed");
	if (player.credits < phase.price) throw new Error("Insufficient credits to take over property");
	const seller = playerById(state, phase.sellerId);
	if (!seller || seller.id === player.id || seller.bankrupt)
		throw new Error("Seller is unavailable");
	const buyer = { ...player, credits: player.credits - phase.price };
	const recipient = { ...seller, credits: seller.credits + phase.price };
	return awaitingEnd(
		{
			...state,
			players: state.players.map((candidate) => {
				if (candidate.id === buyer.id) return buyer;
				if (candidate.id === recipient.id) return recipient;
				return candidate;
			}),
			assets: state.assets.map((candidate) =>
				candidate.spaceIndex === phase.spaceIndex
					? { ...candidate, ownerId: buyer.id, tier: 0, mortgaged: false }
					: candidate,
			),
		},
		phase.dice,
	);
}

export function passTakeover(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "takeover") throw new Error("No takeover is pending");
	return resolveRent(state, state.phase.dice);
}

export function declareBankruptcy(state: GameState): GameState {
	assertGameState(state);
	if (state.phase.status !== "liquidation") throw new Error("Liquidation is not active");
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const creditor =
		state.phase.creditorId === null ? null : playerById(state, state.phase.creditorId);
	if (creditor && (creditor.bankrupt || creditor.id === player.id)) {
		throw new Error("Bankruptcy creditor is invalid");
	}
	if (state.phase.continuation.kind === "upgrade" && !state.phase.mutated) {
		throw new Error("Cancel the pending upgrade instead of declaring bankruptcy");
	}
	if (!canDeclareBankruptcy(state)) {
		throw new Error(
			"Debt can still be settled; liquidate assets or pay before declaring bankruptcy",
		);
	}
	const eliminated = { ...player, credits: 0, bankrupt: true, heldCards: [] };
	let next: GameState = {
		...state,
		players: state.players.map((candidate) => {
			if (candidate.id === eliminated.id) return eliminated;
			if (creditor && candidate.id === creditor.id) {
				return { ...candidate, credits: candidate.credits + player.credits };
			}
			return candidate;
		}),
	};
	next = {
		...next,
		assets: releaseAssets(next, player.id),
		decks: {
			"cosmic-anomaly": { ...next.decks["cosmic-anomaly"] },
			"subspace-transmission": { ...next.decks["subspace-transmission"] },
		},
	};
	for (const cardId of player.heldCards) {
		const kind = cardById(cardId).kind;
		const deck = next.decks[kind];
		if (!deck.discard.includes(cardId)) {
			next.decks[kind] = { ...deck, discard: [...deck.discard, cardId] };
		}
	}
	return advanceTurn(next);
}
