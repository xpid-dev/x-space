import { assertAuctionPhase } from "./auction-rules";
import { BOARD } from "./board";
import { assertCardDebtProvenance } from "./card-debt-replay";
import { cardById, cardsForKind, isCardId } from "./cards";
import {
	assetAt,
	calculateRent,
	isBuyableSpace,
	playerById,
	spaceAt,
	takeoverPrice,
	validUpgradeTarget,
} from "./economy";
import {
	AI_PROFILES,
	ASSET_TIERS,
	assertDice,
	BLACK_HOLE_INDEX,
	BLACK_HOLE_MAX_TURNS,
	BOARD_SIZE,
	DEFAULT_MODIFIERS,
	FUEL_COST,
	hasDoubles,
	PLAYER_COLORS,
	PLAYER_COUNTS,
	PLAYER_ICONS,
	TURN_LIMIT_ROUNDS,
	upgradeCost,
} from "./rules";
import { validateTradeOffer } from "./trade-rules";
import { turnLimitWinner } from "./turn";
import type { CardId, GameState, Player } from "./types";

function activePlayer(state: GameState): Player {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	return player;
}

function assertCurrentSpace(state: GameState, spaceIndex: number): void {
	if (activePlayer(state).position !== spaceIndex) {
		throw new RangeError("Turn phase must belong to the active player's current space");
	}
}

function assertDecks(state: GameState): void {
	const seen = new Set<string>();
	const held = new Set<string>();
	for (const player of state.players) {
		for (const cardId of player.heldCards) {
			if (!isCardId(cardId) || held.has(cardId) || !cardById(cardId).keepable)
				throw new RangeError("Held cards must be unique keepable canonical cards");
			held.add(cardId);
			seen.add(cardId);
		}
	}
	for (const kind of ["cosmic-anomaly", "subspace-transmission"] as const) {
		const deck = state.decks[kind];
		if (!deck || !Number.isInteger(deck.nextDrawId) || deck.nextDrawId < 0) {
			throw new RangeError("Deck draw sequence must be a non-negative integer");
		}
		const cards: CardId[] = [];
		for (const pile of [deck.draw, deck.discard]) {
			for (const cardId of pile) {
				if (!isCardId(cardId) || cardById(cardId).kind !== kind || seen.has(cardId)) {
					throw new RangeError("Deck cards must be unique canonical cards of the matching kind");
				}
				seen.add(cardId);
				cards.push(cardId);
			}
		}
		const expected = cardsForKind(kind).map((card) => card.id);
		const accounted = [...cards, ...state.players.flatMap((player) => player.heldCards)].filter(
			(cardId) => cardById(cardId).kind === kind,
		);
		if (
			accounted.length !== expected.length ||
			expected.some((cardId) => !accounted.includes(cardId))
		) {
			throw new RangeError(`${kind} deck must account for every card exactly once`);
		}
	}
}

export function assertGameState(state: GameState): void {
	if (!PLAYER_COUNTS.some((count) => count === state.players.length)) {
		throw new RangeError(`A game requires ${PLAYER_COUNTS.join(", ")} players`);
	}
	if (
		!Number.isInteger(state.currentPlayerIndex) ||
		state.currentPlayerIndex < 0 ||
		state.currentPlayerIndex >= state.players.length
	) {
		throw new RangeError("Current player index is out of range");
	}
	if (!Number.isInteger(state.round) || state.round < 0) {
		throw new RangeError("Completed rounds must be a non-negative integer");
	}
	const modifierKeys = Object.keys(state.modifiers);
	const canonicalModifierKeys = Object.keys(DEFAULT_MODIFIERS);
	if (
		modifierKeys.some((key) => !canonicalModifierKeys.includes(key)) ||
		canonicalModifierKeys.some(
			(key) => typeof state.modifiers[key as keyof typeof state.modifiers] !== "boolean",
		)
	) {
		throw new RangeError("Speed modifiers must contain only canonical boolean values");
	}

	const expectedAssetIndexes = BOARD.filter(isBuyableSpace).map((space) => space.index);
	if (
		state.assets.length !== expectedAssetIndexes.length ||
		expectedAssetIndexes.some((index) => !state.assets.some((asset) => asset.spaceIndex === index))
	) {
		throw new RangeError(
			`Assets must contain exactly ${expectedAssetIndexes.length} buyable spaces`,
		);
	}

	const ids = new Set<number>();
	for (const player of state.players) {
		if (!Number.isInteger(player.id) || ids.has(player.id)) {
			throw new RangeError("Player ids must be unique integers");
		}
		ids.add(player.id);
		if (!player.name.trim()) throw new RangeError("Player names cannot be blank");
		if (!PLAYER_COLORS.some((color) => color === player.color))
			throw new RangeError("Unknown player color");
		if (!PLAYER_ICONS.some((icon) => icon === player.icon))
			throw new RangeError("Unknown player icon");
		const controller: unknown = player.controller;
		const aiProfile: unknown = player.aiProfile;
		if (controller === "human") {
			if (aiProfile !== undefined) throw new RangeError("Human seats cannot have an AI profile");
		} else if (controller === "ai") {
			if (!AI_PROFILES.some((profile) => profile === aiProfile)) {
				throw new RangeError("AI seats require a canonical strategy profile");
			}
		} else {
			throw new RangeError("Unknown seat controller");
		}
		if (
			!Number.isInteger(player.position) ||
			player.position < 0 ||
			player.position >= BOARD_SIZE
		) {
			throw new RangeError("Player position is outside the board");
		}
		if (!Number.isFinite(player.credits) || player.credits < 0) {
			throw new RangeError("Player credits must be a non-negative finite number");
		}
		if (
			!Number.isInteger(player.blackHoleTurns) ||
			player.blackHoleTurns < 0 ||
			player.blackHoleTurns > BLACK_HOLE_MAX_TURNS
		) {
			throw new RangeError(
				`Black Hole turn counter must be between zero and ${BLACK_HOLE_MAX_TURNS}`,
			);
		}
		if (player.inBlackHole !== (player.position === BLACK_HOLE_INDEX)) {
			throw new RangeError("Black Hole state must match the player position");
		}
		if (!player.inBlackHole && player.blackHoleTurns !== 0) {
			throw new RangeError("A free player cannot have trapped turns");
		}
	}

	const assetIndexes = new Set<number>();
	for (const asset of state.assets) {
		const space = spaceAt(asset.spaceIndex);
		if (!isBuyableSpace(space) || assetIndexes.has(asset.spaceIndex)) {
			throw new RangeError("Assets must be unique buyable spaces");
		}
		if (!ASSET_TIERS.some((tier) => tier === asset.tier)) {
			throw new RangeError("Asset tier must be a canonical asset tier");
		}
		assetIndexes.add(asset.spaceIndex);
		if (asset.ownerId !== null && !ids.has(asset.ownerId)) {
			throw new RangeError("Asset owner does not exist");
		}
		if (asset.ownerId === null && (asset.tier !== 0 || asset.mortgaged)) {
			throw new RangeError("Unowned assets must be clear");
		}
		if (asset.mortgaged && asset.tier !== 0)
			throw new RangeError("Upgraded assets cannot be mortgaged");
		if (space.kind === "galaxy" && asset.tier !== 0)
			throw new RangeError("Galaxies cannot be upgraded");
		if (asset.ownerId !== null && playerById(state, asset.ownerId)?.bankrupt) {
			throw new RangeError("Bankrupt players cannot own assets");
		}
	}
	if (state.phase.status !== "victory" && activePlayer(state).bankrupt) {
		throw new RangeError("An eliminated player cannot act");
	}
	assertDecks(state);

	switch (state.phase.status) {
		case "awaiting-roll":
			break;
		case "awaiting-end":
			assertDice(state.phase.dice);
			if (state.phase.outcome !== "moved" && state.phase.outcome !== "auto-pay-failed") {
				throw new RangeError("Unknown turn outcome");
			}
			if (state.phase.outcome === "auto-pay-failed") {
				const player = activePlayer(state);
				if (
					!player.inBlackHole ||
					player.blackHoleTurns !== BLACK_HOLE_MAX_TURNS ||
					player.credits >= FUEL_COST ||
					hasDoubles(state.phase.dice) ||
					player.heldCards.includes("escape-thrusters")
				) {
					throw new RangeError(
						"Auto-pay failure requires an unaffordable final non-double roll without Escape Thrusters",
					);
				}
			}
			break;
		case "black-hole-payment": {
			assertDice(state.phase.dice);
			const player = activePlayer(state);
			if (
				!player.inBlackHole ||
				player.blackHoleTurns < 1 ||
				player.blackHoleTurns > BLACK_HOLE_MAX_TURNS
			) {
				throw new RangeError("Fuel payment requires a prior failed trapped roll");
			}
			const finalFailedRoll = player.blackHoleTurns >= BLACK_HOLE_MAX_TURNS;
			if (finalFailedRoll && !player.heldCards.includes("escape-thrusters")) {
				throw new RangeError("Final Black Hole payment requires held Escape Thrusters");
			}
			if (hasDoubles(state.phase.dice)) {
				throw new RangeError("Doubles escape without a fuel payment phase");
			}
			break;
		}
		case "auction":
			assertDice(state.phase.dice);
			assertCurrentSpace(state, state.phase.spaceIndex);
			assertAuctionPhase(state);
			if (assetAt(state, state.phase.spaceIndex).ownerId !== null) {
				throw new RangeError("Auction phase requires an unowned asset");
			}
			break;
		case "trade":
			validateTradeOffer(state, state.phase.offer);
			break;
		case "purchase":
			assertDice(state.phase.dice);
			assertCurrentSpace(state, state.phase.spaceIndex);
			if (!isBuyableSpace(spaceAt(state.phase.spaceIndex))) {
				throw new RangeError("Purchase phase requires a buyable asset");
			}
			if (assetAt(state, state.phase.spaceIndex).ownerId !== null) {
				throw new RangeError("Purchase phase requires an unowned asset");
			}
			break;
		case "upgrade": {
			assertDice(state.phase.dice);
			assertCurrentSpace(state, state.phase.spaceIndex);
			const player = activePlayer(state);
			if (
				assetAt(state, state.phase.spaceIndex).ownerId !== player.id ||
				!validUpgradeTarget(state, state.phase.spaceIndex, state.phase.targetTier)
			) {
				throw new RangeError("Upgrade phase has an invalid asset or target tier");
			}
			break;
		}
		case "card": {
			assertDice(state.phase.dice);
			assertCurrentSpace(state, state.phase.spaceIndex);
			const space = spaceAt(state.phase.spaceIndex);
			const definition = cardById(state.phase.cardId);
			const deck = state.decks[definition.kind];
			if (
				space.kind !== "card" ||
				space.cardType !== definition.kind ||
				!deck.discard.includes(state.phase.cardId) ||
				deck.discard[deck.discard.length - 1] !== state.phase.cardId ||
				!Number.isInteger(state.phase.drawId) ||
				state.phase.drawId < 1 ||
				deck.nextDrawId !== state.phase.drawId
			) {
				throw new RangeError("Card phase has an invalid draw or card space");
			}
			break;
		}
		case "takeover": {
			assertDice(state.phase.dice);
			assertCurrentSpace(state, state.phase.spaceIndex);
			const space = spaceAt(state.phase.spaceIndex);
			const asset = assetAt(state, state.phase.spaceIndex);
			const seller = playerById(state, state.phase.sellerId);
			if (
				space.kind !== "property" ||
				asset.ownerId !== state.phase.sellerId ||
				asset.tier !== 0 ||
				!seller ||
				seller.bankrupt ||
				seller.id === activePlayer(state).id ||
				!state.modifiers.hostileTakeover ||
				typeof state.phase.price !== "number" ||
				takeoverPrice(state, state.phase.spaceIndex) !== state.phase.price
			) {
				throw new RangeError("Takeover phase has an invalid asset, seller, or price");
			}
			break;
		}
		case "liquidation": {
			assertDice(state.phase.dice);
			assertCurrentSpace(state, state.phase.spaceIndex);
			if (!Number.isInteger(state.phase.debt) || state.phase.debt <= 0) {
				throw new RangeError("Liquidation debt must be a positive integer");
			}
			if (state.phase.mutated !== undefined && typeof state.phase.mutated !== "boolean") {
				throw new RangeError("Liquidation mutation flag must be boolean");
			}
			const continuation = state.phase.continuation;
			if (continuation.kind === "card") {
				const space = spaceAt(state.phase.spaceIndex);
				const definition = cardById(continuation.cardId);
				const deck = state.decks[definition.kind];
				const effect = definition.effect;
				assertCardDebtProvenance(state, continuation);
				const isCreditEffect =
					effect.kind === "credits" ||
					effect.kind === "per-outpost" ||
					effect.kind === "per-galaxy";
				const expectedFee = isCreditEffect ? effect.amount * continuation.basis : 0;
				if (
					space.kind !== "card" ||
					space.cardType !== definition.kind ||
					!isCreditEffect ||
					!deck.discard.includes(continuation.cardId) ||
					deck.discard[deck.discard.length - 1] !== continuation.cardId ||
					!Number.isInteger(continuation.drawId) ||
					continuation.drawId < 1 ||
					deck.nextDrawId !== continuation.drawId ||
					!Number.isInteger(continuation.basis) ||
					continuation.basis < 1 ||
					(effect.kind === "credits" && continuation.basis !== 1) ||
					!Number.isInteger(continuation.fee) ||
					continuation.fee >= 0 ||
					continuation.fee !== expectedFee ||
					state.phase.creditorId !== null ||
					state.phase.debt !== Math.abs(continuation.fee)
				) {
					throw new RangeError("Card liquidation has an invalid debt source or amount");
				}
			} else if (continuation.kind === "end-turn") {
				const asset = assetAt(state, state.phase.spaceIndex);
				if (
					state.phase.creditorId === null ||
					asset.ownerId !== state.phase.creditorId ||
					state.phase.debt !== calculateRent(state, state.phase.spaceIndex)
				) {
					throw new RangeError("End-turn liquidation has invalid rent debt");
				}
			} else if (continuation.kind === "upgrade") {
				const asset = assetAt(state, state.phase.spaceIndex);
				const space = spaceAt(state.phase.spaceIndex);
				if (
					asset.ownerId !== activePlayer(state).id ||
					state.phase.creditorId !== null ||
					state.phase.debt !== upgradeCost(space.basePrice)
				) {
					throw new RangeError("Upgrade liquidation has invalid upgrade debt");
				}
			} else {
				throw new RangeError("Unknown liquidation continuation");
			}
			const creditor =
				state.phase.creditorId === null ? null : playerById(state, state.phase.creditorId);
			if (
				state.phase.creditorId !== null &&
				(!creditor || creditor.bankrupt || creditor.id === activePlayer(state).id)
			) {
				throw new RangeError("Liquidation creditor is invalid");
			}
			if (
				continuation.kind === "upgrade" &&
				!validUpgradeTarget(state, state.phase.spaceIndex, continuation.targetTier)
			) {
				throw new RangeError("Upgrade liquidation has an invalid continuation");
			}
			break;
		}
		case "victory": {
			const active = state.players.filter((player) => !player.bankrupt);
			const winner = playerById(state, state.phase.winnerId);
			if (!winner || winner.bankrupt) throw new RangeError("Victory winner must be active");
			if (
				state.phase.reason !== undefined &&
				state.phase.reason !== "elimination" &&
				state.phase.reason !== "turn-limit"
			) {
				throw new RangeError("Unknown victory reason");
			}
			if (state.phase.reason === "turn-limit") {
				if (!state.modifiers.turnLimit || state.round !== TURN_LIMIT_ROUNDS) {
					throw new RangeError("Turn Limit victory requires exactly 20 completed rounds");
				}
				const expected = turnLimitWinner(state);
				if (expected.id !== state.phase.winnerId) {
					throw new RangeError("Turn Limit winner must have the highest net worth");
				}
			} else if (active.length !== 1 || active[0].id !== state.phase.winnerId) {
				throw new RangeError("Victory requires exactly one active player");
			}
			break;
		}
		default:
			throw new RangeError("Unknown turn phase");
	}
}
