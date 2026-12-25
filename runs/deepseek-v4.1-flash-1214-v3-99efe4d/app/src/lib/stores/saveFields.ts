import { BOARD_SIZE, getSpace } from "$lib/engine/board";
import { CARD_DECKS, type CardDefinition, getCard } from "$lib/engine/cards";
import { isShipColor, isShipIcon, MAX_PLAYER_NAME } from "$lib/engine/setup";
import type {
	AiProfile,
	BlackHoleEscape,
	CardDeck,
	DeckState,
	GameModifiers,
	MoveResult,
	Ownership,
	PendingCard,
	PendingDebt,
	PendingPrompt,
	Player,
	SeatController,
	UpgradeLevel,
} from "$lib/engine/types";

export type Rec = Record<string, unknown>;

export const ESCAPES: readonly BlackHoleEscape[] = ["doubles", "fuel", "auto-fuel", "thruster"];

export function isRec(value: unknown): value is Rec {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isInt(
	value: unknown,
	min = Number.MIN_SAFE_INTEGER,
	max = Number.MAX_SAFE_INTEGER,
): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

export function isStr(value: unknown): value is string {
	return typeof value === "string";
}

export function isBool(value: unknown): value is boolean {
	return typeof value === "boolean";
}

export function oneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
	return typeof value === "string" && (options as readonly string[]).includes(value);
}

export function isPlayerId(value: unknown, count: number): value is number {
	return isInt(value, 0, count - 1);
}

export function parseRoll(value: unknown): readonly [number, number] | null | undefined {
	if (value === null) return null;
	if (!Array.isArray(value) || value.length !== 2) return undefined;
	const [a, b] = value;
	if (!isInt(a, 1, 6) || !isInt(b, 1, 6)) return undefined;
	return [a, b] as const;
}

export function validCardId(value: unknown, deck?: CardDeck): CardDefinition | null {
	if (!isStr(value)) return null;
	const card = getCard(value);
	if (!card) return null;
	if (deck !== undefined && card.deck !== deck) return null;
	return card;
}

function parseDeck(value: unknown, deck: CardDeck): DeckState | null {
	if (!isRec(value)) return null;
	const draw = value.drawPile;
	const discard = value.discardPile;
	if (!Array.isArray(draw) || !Array.isArray(discard)) return null;
	const seen = new Set<string>();
	const parsePile = (pile: unknown[]): string[] | null => {
		const result: string[] = [];
		for (const entry of pile) {
			const card = validCardId(entry, deck);
			if (!card || seen.has(card.id)) return null;
			seen.add(card.id);
			result.push(card.id);
		}
		return result;
	};
	const drawPile = parsePile(draw);
	const discardPile = parsePile(discard);
	if (!drawPile || !discardPile) return null;
	return { drawPile, discardPile };
}

export function parseDecks(value: unknown): Record<CardDeck, DeckState> | null {
	if (!isRec(value)) return null;
	const decks = {} as Record<CardDeck, DeckState>;
	for (const deck of CARD_DECKS) {
		const parsed = parseDeck(value[deck], deck);
		if (!parsed) return null;
		decks[deck] = parsed;
	}
	return decks;
}

export function parsePendingCard(
	value: unknown,
	playerCount: number,
): PendingCard | null | undefined {
	if (value === null) return null;
	if (!isRec(value)) return undefined;
	if (!oneOf(value.deck, CARD_DECKS) || !isPlayerId(value.playerId, playerCount)) {
		return undefined;
	}
	const deck = value.deck;
	const card = validCardId(value.cardId, deck);
	if (!card) return undefined;
	return { cardId: card.id, playerId: value.playerId, deck };
}

export function parseSeatMetadata(
	value: Rec,
): { controller: SeatController; aiProfile: AiProfile | null } | null {
	if (value.controller === "human") {
		return value.aiProfile === null ? { controller: "human", aiProfile: null } : null;
	}
	if (value.controller === "ai") {
		if (value.aiProfile === "conservative" || value.aiProfile === "aggressive") {
			return { controller: "ai", aiProfile: value.aiProfile };
		}
	}
	return null;
}

export function parsePlayer(value: unknown, index: number): Player | null {
	if (!isRec(value)) return null;
	if (!isInt(value.id, 0, 3) || value.id !== index) return null;
	if (!isStr(value.name) || value.name.trim().length === 0 || value.name.length > MAX_PLAYER_NAME) {
		return null;
	}
	if (!isInt(value.credits, 0) || !isInt(value.position, 0, BOARD_SIZE - 1)) return null;
	if (
		!isBool(value.inBlackHole) ||
		!isInt(value.blackHoleTurns, 0, 2) ||
		!isBool(value.active) ||
		!isBool(value.bankrupt)
	) {
		return null;
	}
	if (!isStr(value.color) || !isShipColor(value.color)) return null;
	if (!isStr(value.icon) || !isShipIcon(value.icon)) return null;
	const seat = parseSeatMetadata(value);
	if (!seat) return null;
	if (!Array.isArray(value.heldThrusters)) return null;
	const heldThrusters: string[] = [];
	for (const entry of value.heldThrusters) {
		const card = validCardId(entry);
		if (card?.effect.kind !== "thruster") return null;
		heldThrusters.push(card.id);
	}
	return {
		id: value.id,
		name: value.name,
		credits: value.credits,
		position: value.position,
		inBlackHole: value.inBlackHole,
		blackHoleTurns: value.blackHoleTurns,
		active: value.active,
		bankrupt: value.bankrupt,
		color: value.color,
		icon: value.icon,
		controller: seat.controller,
		aiProfile: seat.aiProfile,
		heldThrusters,
	};
}

export function parseOwnership(
	value: unknown,
	playerCount: number,
): readonly (Ownership | null)[] | null {
	if (!Array.isArray(value) || value.length !== BOARD_SIZE) return null;
	const result: (Ownership | null)[] = [];
	for (let index = 0; index < value.length; index += 1) {
		const entry = value[index];
		if (entry === null) {
			result.push(null);
			continue;
		}
		if (!isRec(entry)) return null;
		if (!isPlayerId(entry.ownerId, playerCount) || !isInt(entry.level, 0, 4)) return null;
		if (!isBool(entry.mortgaged)) return null;
		const space = getSpace(index);
		if (space.kind !== "property" && space.kind !== "galaxy") return null;
		if (space.kind === "galaxy" && entry.level !== 0) return null;
		result.push({
			ownerId: entry.ownerId,
			level: entry.level as UpgradeLevel,
			mortgaged: entry.mortgaged,
		});
	}
	return result;
}

export function parseDebt(value: unknown, playerCount: number): PendingDebt | null | undefined {
	if (value === null) return null;
	if (!isRec(value)) return undefined;
	if (!isInt(value.amount, 1) || !oneOf(value.reason, ["rent", "fuel", "card"] as const)) {
		return undefined;
	}
	if (value.creditorId !== null && !isPlayerId(value.creditorId, playerCount)) return undefined;
	if (value.escape !== undefined && !oneOf(value.escape, ESCAPES)) return undefined;
	const debt: PendingDebt = {
		amount: value.amount,
		creditorId: value.creditorId,
		reason: value.reason,
	};
	if (value.escape !== undefined) debt.escape = value.escape;
	return debt;
}

export function parsePrompt(value: unknown, playerCount: number): PendingPrompt | null | undefined {
	if (value === null) return null;
	if (!isRec(value)) return undefined;
	if (!isInt(value.spaceIndex, 0, BOARD_SIZE - 1) || !isPlayerId(value.playerId, playerCount)) {
		return undefined;
	}
	return { spaceIndex: value.spaceIndex, playerId: value.playerId };
}

export function parseModifiers(value: unknown): GameModifiers | null {
	if (!isRec(value)) return null;
	if (!isBool(value.quickStart) || !isBool(value.turnLimit) || !isBool(value.hostileTakeover)) {
		return null;
	}
	return {
		quickStart: value.quickStart,
		turnLimit: value.turnLimit,
		hostileTakeover: value.hostileTakeover,
	};
}

function parseWarp(value: unknown): MoveResult["warp"] | null | undefined {
	if (value === undefined || value === null) return undefined;
	if (!isRec(value)) return undefined;
	const { from, to } = value;
	if (from === 7 && to === 21) return { from: 7, to: 21 };
	if (from === 21 && to === 7) return { from: 21, to: 7 };
	return undefined;
}

export function parseMove(value: unknown, playerCount: number): MoveResult | null | undefined {
	if (value === null) return null;
	if (!isRec(value)) return undefined;
	if (!isPlayerId(value.playerId, playerCount)) return undefined;
	if (!isInt(value.from, 0, BOARD_SIZE - 1) || !isInt(value.to, 0, BOARD_SIZE - 1)) {
		return undefined;
	}
	if (!Array.isArray(value.steps) || value.steps.length === 0) return undefined;
	const steps: number[] = [];
	for (const step of value.steps) {
		if (!isInt(step, 0, BOARD_SIZE - 1)) return undefined;
		steps.push(step);
	}
	if (!isInt(value.earthGrants, 0) || !isBool(value.trappedByBlackHole)) return undefined;
	const warp = parseWarp(value.warp);
	if (value.warp !== undefined && !warp) return undefined;
	if (value.escapedBlackHole !== undefined && !oneOf(value.escapedBlackHole, ESCAPES)) {
		return undefined;
	}
	const move: MoveResult = {
		playerId: value.playerId,
		from: value.from,
		to: value.to,
		steps,
		earthGrants: value.earthGrants,
		trappedByBlackHole: value.trappedByBlackHole,
	};
	if (warp) move.warp = warp;
	if (value.escapedBlackHole !== undefined) move.escapedBlackHole = value.escapedBlackHole;
	return move;
}
