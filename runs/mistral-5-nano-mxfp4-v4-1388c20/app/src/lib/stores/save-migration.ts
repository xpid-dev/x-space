import { migrateLegacyCardDebt } from "$lib/engine/card-debt-replay";
import { isCardId } from "$lib/engine/cards";
import { normalizeSeatSetup } from "$lib/engine/game";
import {
	ACTIVITY_LIMIT,
	AI_PROFILES,
	ASSET_TIERS,
	assertDice,
	PLAYER_COLORS,
	PLAYER_COUNTS,
	PLAYER_ICONS,
} from "$lib/engine/rules";
import type {
	AssetState,
	AssetTier,
	CardDebtMutation,
	CardDebtProvenance,
	CardId,
	CardKind,
	DebtContinuation,
	DeckState,
	Dice,
	GameState,
	Player,
	PlayerColor,
	PlayerIcon,
	PlayerSetup,
	SpeedModifiers,
	TradeOffer,
	TradeSide,
	TurnPhase,
} from "$lib/engine/types";
import { assertGameState } from "$lib/engine/validation";
import { assertSavedCardQueue } from "./card-queue";
import { type ControllerSession, SAVE_SCHEMA_VERSION, type SaveEnvelope } from "./save-types";
import { isRecord } from "./storage";

type SupportedSaveSchemaVersion = 1 | 2 | typeof SAVE_SCHEMA_VERSION;
type CardDebtMigration = "always" | "owned-only" | false;
type UnknownRecord = Record<string, unknown>;

export { isRecord } from "./storage";

function record(value: unknown, label: string): UnknownRecord {
	if (!isRecord(value)) throw new RangeError(`${label} must be an object`);
	return value;
}

function array(value: unknown, label: string): readonly unknown[] {
	if (!Array.isArray(value)) throw new RangeError(`${label} must be an array`);
	return value;
}

function text(value: unknown, label: string): string {
	if (typeof value !== "string") throw new RangeError(`${label} must be a string`);
	return value;
}

function boolean(value: unknown, label: string): boolean {
	if (typeof value !== "boolean") throw new RangeError(`${label} must be a boolean`);
	return value;
}

function number(value: unknown, label: string): number {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		throw new RangeError(`${label} must be a finite number`);
	}
	return value;
}

function integer(value: unknown, label: string): number {
	const parsed = number(value, label);
	if (!Number.isInteger(parsed)) throw new RangeError(`${label} must be an integer`);
	return parsed;
}

function nullableInteger(value: unknown, label: string): number | null {
	return value === null ? null : integer(value, label);
}

function enumValue<T extends string>(values: readonly T[], value: unknown, label: string): T {
	for (const candidate of values) if (value === candidate) return candidate;
	throw new RangeError(`${label} is not canonical`);
}

function tier(value: unknown): AssetTier {
	for (const candidate of ASSET_TIERS) if (value === candidate) return candidate;
	throw new RangeError("Asset tier is not canonical");
}

function cardId(value: unknown): CardId {
	if (!isCardId(value)) throw new RangeError("Card ID is not canonical");
	return value;
}

function dice(value: unknown): Dice {
	const values = array(value, "Dice").map((die) => integer(die, "Die"));
	assertDice(values);
	return values;
}

function playerColor(value: unknown): PlayerColor {
	return enumValue(PLAYER_COLORS, value, "Player color");
}

function playerIcon(value: unknown): PlayerIcon {
	return enumValue(PLAYER_ICONS, value, "Player icon");
}

function parsePlayer(value: unknown, schemaVersion: SupportedSaveSchemaVersion): Player {
	const input = record(value, "Player");
	const legacy = schemaVersion === 1;
	if (legacy && (input.controller === "ai" || input.aiProfile !== undefined)) {
		throw new RangeError("Legacy players cannot contain AI seat metadata");
	}
	const hasSeatMetadata = input.controller !== undefined || input.aiProfile !== undefined;
	if (!hasSeatMetadata && schemaVersion === SAVE_SCHEMA_VERSION) {
		throw new RangeError("Current-schema players require seat metadata");
	}
	const controller = hasSeatMetadata
		? enumValue(["human", "ai"] as const, input.controller, "Seat controller")
		: "human";
	const aiProfile =
		input.aiProfile === undefined
			? undefined
			: enumValue(AI_PROFILES, input.aiProfile, "AI profile");
	const seatInput: PlayerSetup = {
		name: text(input.name, "Player name"),
		color: playerColor(input.color),
		icon: playerIcon(input.icon),
		controller,
		...(aiProfile ? { aiProfile } : {}),
	};
	const seat = normalizeSeatSetup(seatInput);
	return {
		id: integer(input.id, "Player ID"),
		...seat,
		credits: number(input.credits, "Player credits"),
		position: integer(input.position, "Player position"),
		inBlackHole: boolean(input.inBlackHole, "Black Hole flag"),
		blackHoleTurns: integer(input.blackHoleTurns, "Black Hole turns"),
		bankrupt: boolean(input.bankrupt, "Bankrupt flag"),
		heldCards: array(input.heldCards, "Held cards").map(cardId),
	};
}

function parseAsset(value: unknown): AssetState {
	const input = record(value, "Asset");
	return {
		spaceIndex: integer(input.spaceIndex, "Asset space"),
		ownerId: nullableInteger(input.ownerId, "Asset owner"),
		tier: tier(input.tier),
		mortgaged: boolean(input.mortgaged, "Mortgaged flag"),
	};
}

function parseCardDebtMutation(value: unknown): CardDebtMutation {
	const input = record(value, "Card debt mutation");
	const kind = text(input.kind, "Card debt mutation kind");
	const spaceIndex = integer(input.spaceIndex, "Card debt mutation space");
	const proceeds = integer(input.proceeds, "Card debt mutation proceeds");
	if (kind === "sell") {
		return {
			kind,
			spaceIndex,
			fromTier: tier(input.fromTier),
			toTier: tier(input.toTier),
			proceeds,
		};
	}
	if (kind === "mortgage") return { kind, spaceIndex, proceeds };
	throw new RangeError("Unknown card debt mutation");
}

function parseCardProvenance(value: unknown, legacy: boolean): CardDebtProvenance {
	const input = record(value, "Card debt provenance");
	const mutations =
		input.mutations === undefined && legacy
			? undefined
			: array(input.mutations, "Card debt mutations").map(parseCardDebtMutation);
	return {
		fee: integer(input.fee, "Original card fee"),
		sourceAssets: array(input.sourceAssets, "Original card source assets").map(parseAsset),
		...(mutations ? { mutations } : {}),
	};
}

function parseDeck(value: unknown): DeckState {
	const input = record(value, "Deck");
	return {
		draw: array(input.draw, "Deck draw pile").map(cardId),
		discard: array(input.discard, "Deck discard pile").map(cardId),
		nextDrawId: integer(input.nextDrawId, "Deck draw sequence"),
	};
}

function parseModifiers(value: unknown): SpeedModifiers {
	const input = record(value, "Speed modifiers");
	return {
		quickStart: boolean(input.quickStart, "Quick Start"),
		turnLimit: boolean(input.turnLimit, "Turn Limit"),
		hostileTakeover: boolean(input.hostileTakeover, "Hostile Takeover"),
	};
}

function parseContinuation(value: unknown): DebtContinuation {
	const input = record(value, "Debt continuation");
	const kind = text(input.kind, "Continuation kind");
	if (kind === "end-turn") return { kind };
	if (kind === "upgrade") return { kind, targetTier: tier(input.targetTier) };
	if (kind === "card") {
		return {
			kind,
			cardId: cardId(input.cardId),
			drawId: integer(input.drawId, "Card draw sequence"),
			fee: integer(input.fee, "Card fee"),
			basis: integer(input.basis, "Card ownership basis"),
			sourceAssets: array(input.sourceAssets, "Card source assets").map(parseAsset),
			originalFee: integer(input.originalFee, "Original card fee"),
			originalSourceAssets: array(input.originalSourceAssets, "Original card source assets").map(
				parseAsset,
			),
			provenanceHash: text(input.provenanceHash, "Card provenance hash"),
		};
	}
	throw new RangeError("Unknown debt continuation");
}

function parseTradeSide(value: unknown): TradeSide {
	const input = record(value, "Trade side");
	return {
		credits: integer(input.credits, "Trade credits"),
		spaceIndexes: array(input.spaceIndexes, "Trade assets").map((index) =>
			integer(index, "Trade asset"),
		),
		escapeThrusters: integer(input.escapeThrusters, "Trade Escape Thrusters"),
	};
}

function parseTradeOffer(value: unknown): TradeOffer {
	const input = record(value, "Trade offer");
	return {
		proposerId: integer(input.proposerId, "Trade proposer"),
		recipientId: integer(input.recipientId, "Trade recipient"),
		proposerSide: parseTradeSide(input.proposerSide),
		recipientSide: parseTradeSide(input.recipientSide),
	};
}

function parsePhase(value: unknown, schemaVersion: SupportedSaveSchemaVersion): TurnPhase {
	const input = record(value, "Turn phase");
	const status = text(input.status, "Turn phase status");
	if ((status === "auction" || status === "trade") && schemaVersion !== SAVE_SCHEMA_VERSION) {
		throw new RangeError(`${status} phases require schema v${SAVE_SCHEMA_VERSION}`);
	}
	switch (status) {
		case "awaiting-roll":
			return { status };
		case "awaiting-end":
			return {
				status,
				dice: dice(input.dice),
				outcome: enumValue(["moved", "auto-pay-failed"] as const, input.outcome, "Turn outcome"),
			};
		case "black-hole-payment":
			return { status, dice: dice(input.dice) };
		case "auction":
			return {
				status,
				dice: dice(input.dice),
				spaceIndex: integer(input.spaceIndex, "Space index"),
				bidders: array(input.bidders, "Auction bidders").map((id) => integer(id, "Bidder ID")),
				dropped: array(input.dropped, "Auction drops").map((id) => integer(id, "Bidder ID")),
				bidderId: nullableInteger(input.bidderId, "Highest bidder"),
				highestBid: integer(input.highestBid, "Highest bid"),
				actorId: integer(input.actorId, "Auction actor"),
			};
		case "trade":
			return { status, offer: parseTradeOffer(input.offer) };
		case "purchase":
			return {
				status,
				dice: dice(input.dice),
				spaceIndex: integer(input.spaceIndex, "Space index"),
			};
		case "upgrade":
			return {
				status,
				dice: dice(input.dice),
				spaceIndex: integer(input.spaceIndex, "Space index"),
				targetTier: tier(input.targetTier),
			};
		case "card":
			return {
				status,
				dice: dice(input.dice),
				spaceIndex: integer(input.spaceIndex, "Space index"),
				cardId: cardId(input.cardId),
				drawId: integer(input.drawId, "Card draw sequence"),
			};
		case "takeover":
			return {
				status,
				dice: dice(input.dice),
				spaceIndex: integer(input.spaceIndex, "Space index"),
				sellerId: integer(input.sellerId, "Seller ID"),
				price: number(input.price, "Takeover price"),
			};
		case "liquidation": {
			const mutated =
				input.mutated === undefined ? {} : { mutated: boolean(input.mutated, "Mutation flag") };
			return {
				status,
				dice: dice(input.dice),
				spaceIndex: integer(input.spaceIndex, "Space index"),
				debt: integer(input.debt, "Debt"),
				creditorId: nullableInteger(input.creditorId, "Creditor ID"),
				continuation: parseContinuation(input.continuation),
				...mutated,
			};
		}
		case "victory": {
			const reason =
				input.reason === undefined
					? {}
					: {
							reason: enumValue(
								["elimination", "turn-limit"] as const,
								input.reason,
								"Victory reason",
							),
						};
			return { status, winnerId: integer(input.winnerId, "Winner ID"), ...reason };
		}
		default:
			throw new RangeError("Unknown turn phase");
	}
}

function parseGameStateVersion(
	value: unknown,
	schemaVersion: SupportedSaveSchemaVersion,
	cardDebtMigration: CardDebtMigration,
): GameState {
	const legacy = schemaVersion === 1;
	const input = record(value, "Game state");
	const decksInput = record(input.decks, "Decks");
	const decks: Record<CardKind, DeckState> = {
		"cosmic-anomaly": parseDeck(decksInput["cosmic-anomaly"]),
		"subspace-transmission": parseDeck(decksInput["subspace-transmission"]),
	};
	const state: GameState = {
		players: array(input.players, "Players").map((player) => parsePlayer(player, schemaVersion)),
		currentPlayerIndex: integer(input.currentPlayerIndex, "Current player index"),
		phase: parsePhase(input.phase, schemaVersion),
		assets: array(input.assets, "Assets").map(parseAsset),
		decks,
		modifiers: parseModifiers(input.modifiers),
		round: integer(input.round, "Round"),
		...(input.cardDebtProvenance === undefined
			? {}
			: { cardDebtProvenance: parseCardProvenance(input.cardDebtProvenance, legacy) }),
	};
	if (!PLAYER_COUNTS.some((count) => count === state.players.length)) {
		throw new RangeError("Invalid player count");
	}
	const ownedOnlyDebt =
		state.phase.status === "liquidation" &&
		state.phase.continuation.kind === "card" &&
		state.cardDebtProvenance !== undefined &&
		state.cardDebtProvenance.sourceAssets.length !== state.assets.length;
	const migrated =
		cardDebtMigration === "always" || (cardDebtMigration === "owned-only" && ownedOnlyDebt)
			? migrateLegacyCardDebt(state)
			: state;
	assertGameState(migrated);
	return migrated;
}

export function parseGameState(
	value: unknown,
	legacy = false,
	cardDebtMigration: CardDebtMigration = legacy ? "always" : false,
): GameState {
	return parseGameStateVersion(value, legacy ? 1 : SAVE_SCHEMA_VERSION, cardDebtMigration);
}

function parseSession(value: unknown): ControllerSession {
	const input = record(value, "Controller session");
	const activity = array(input.activity, "Activity").map((message) =>
		text(message, "Activity message"),
	);
	if (activity.length > ACTIVITY_LIMIT) throw new RangeError("Activity is too long");
	let diceSession: ControllerSession["dice"];
	if (input.dice !== undefined) {
		const diceInput = record(input.dice, "Dice session");
		const queue = array(diceInput.queue, "Dice queue").map((roll) => dice(roll));
		const strict = boolean(diceInput.strict, "Strict dice flag");
		if (!strict && queue.length > 0) throw new RangeError("Random dice cannot have a strict queue");
		diceSession = { queue, strict };
	}
	const cards =
		input.cards === undefined ? undefined : array(input.cards, "Card queue").map(cardId);
	return { activity, ...(diceSession ? { dice: diceSession } : {}), ...(cards ? { cards } : {}) };
}

export function parseSave(value: unknown): SaveEnvelope {
	const input = record(value, "Save envelope");
	const version = input.schemaVersion;
	if (version !== 1 && version !== 2 && version !== SAVE_SCHEMA_VERSION) {
		throw new RangeError("Incompatible save schema");
	}
	const state = parseGameStateVersion(
		input.state,
		version,
		version === 1 ? "always" : version === 2 ? "owned-only" : false,
	);
	const session = input.session === undefined ? undefined : parseSession(input.session);
	if (session?.cards) assertSavedCardQueue(state, session);
	return {
		schemaVersion: SAVE_SCHEMA_VERSION,
		state,
		...(session ? { session } : {}),
	};
}

export function saveNeedsMigration(value: unknown): boolean {
	if (!isRecord(value) || !isRecord(value.state) || !Array.isArray(value.state.players))
		return false;
	return value.schemaVersion === 1 || value.schemaVersion === 2;
}

export type { ControllerSession, SaveEnvelope } from "./save-types";
export { SAVE_SCHEMA_VERSION } from "./save-types";
