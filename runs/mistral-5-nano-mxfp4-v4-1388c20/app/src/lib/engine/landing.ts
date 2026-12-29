import { beginAuction } from "./auction";
import { drawCard } from "./cards";
import {
	assetAt,
	calculateRent,
	canUpgrade,
	isBuyableSpace,
	nextUpgradeTier,
	playerById,
	spaceAt,
	takeoverPrice,
} from "./economy";
import { awaitingEnd, debtState, replacePlayer } from "./state";
import type { CardId, Dice, GameState, Player, RandomSource } from "./types";

export interface LandingOptions {
	readonly random?: RandomSource;
	readonly preferredCard?: CardId;
	readonly drawCards?: boolean;
	readonly allowTakeover?: boolean;
}

export function settleAssetLanding(
	state: GameState,
	dice: Dice,
	options: LandingOptions = {},
): GameState {
	const player = state.players[state.currentPlayerIndex];
	if (!player) throw new RangeError("Current player does not exist");
	const space = spaceAt(player.position);
	if (!isBuyableSpace(space)) return awaitingEnd(state, dice);
	const asset = assetAt(state, space.index);
	if (asset.ownerId === null) {
		if (player.credits < space.basePrice) {
			return beginAuction(
				{ ...state, phase: { status: "purchase", dice, spaceIndex: space.index } },
				dice,
				space.index,
			);
		}
		return { ...state, phase: { status: "purchase", dice, spaceIndex: space.index } };
	}
	const owner = playerById(state, asset.ownerId);
	if (!owner || owner.bankrupt) throw new RangeError("Asset owner is unavailable");
	if (owner.id === player.id) {
		if (space.kind === "property" && canUpgrade(state, space.index)) {
			return {
				...state,
				phase: {
					status: "upgrade",
					dice,
					spaceIndex: space.index,
					targetTier: nextUpgradeTier(asset.tier),
				},
			};
		}
		return awaitingEnd(state, dice);
	}
	const price = options.allowTakeover === false ? null : takeoverPrice(state, space.index);
	if (price !== null) {
		return {
			...state,
			phase: { status: "takeover", dice, spaceIndex: space.index, sellerId: owner.id, price },
		};
	}
	if (asset.mortgaged) return awaitingEnd(state, dice);
	const rent = calculateRent(state, space.index);
	if (rent === 0) return awaitingEnd(state, dice);
	if (player.credits < rent) {
		return debtState(state, dice, space.index, rent, owner.id, { kind: "end-turn" });
	}
	const payer = { ...player, credits: player.credits - rent };
	const recipient = { ...owner, credits: owner.credits + rent };
	return awaitingEnd(
		{
			...state,
			players: state.players.map((candidate) =>
				candidate.id === payer.id ? payer : candidate.id === recipient.id ? recipient : candidate,
			),
		},
		dice,
	);
}

export function land(
	state: GameState,
	player: Player,
	dice: Dice,
	options: LandingOptions = {},
): GameState {
	const next = replacePlayer(state, player);
	const space = spaceAt(player.position);
	if (space.kind === "card" && options.drawCards !== false) {
		const drawn = drawCard(next, space.cardType, options.random, options.preferredCard);
		if (!drawn) return awaitingEnd(next, dice);
		return {
			...drawn.state,
			phase: {
				status: "card",
				dice,
				spaceIndex: space.index,
				cardId: drawn.cardId,
				drawId: drawn.drawId,
			},
		};
	}
	return settleAssetLanding(next, dice, options);
}

export function resolveRent(state: GameState, dice: Dice): GameState {
	return settleAssetLanding(state, dice, { allowTakeover: false });
}
