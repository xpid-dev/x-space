import { BOARD } from "./board";
import { ownedGalaxyCount, ownedOutpostCount } from "./economy";
import { BOARD_SIZE } from "./rules";
import type {
	CardDefinition,
	CardEffect,
	CardId,
	CardKind,
	DeckState,
	GameState,
	RandomSource,
} from "./types";

export const CARD_CATALOG = [
	{
		id: "gravity-surge",
		kind: "cosmic-anomaly",
		name: "Gravity Surge",
		icon: "black-hole",
		effect: { kind: "trap" },
	},
	{
		id: "solar-flare",
		kind: "cosmic-anomaly",
		name: "Solar Flare",
		icon: "solar",
		effect: { kind: "per-outpost", amount: -25 },
	},
	{
		id: "hyperjump",
		kind: "cosmic-anomaly",
		name: "Hyperjump",
		icon: "jump",
		effect: { kind: "move-to", position: 27 },
	},
	{
		id: "asteroid-field",
		kind: "cosmic-anomaly",
		name: "Asteroid Field",
		icon: "asteroid",
		effect: { kind: "credits", amount: -40 },
	},
	{
		id: "solar-wind",
		kind: "cosmic-anomaly",
		name: "Solar Wind",
		icon: "wind",
		effect: { kind: "credits", amount: 75 },
	},
	{
		id: "gravity-well",
		kind: "cosmic-anomaly",
		name: "Gravity Well",
		icon: "galaxy",
		effect: { kind: "per-galaxy", amount: -20 },
	},
	{
		id: "warp-current",
		kind: "cosmic-anomaly",
		name: "Warp Current",
		icon: "warp",
		effect: { kind: "move", distance: 7 },
	},
	{
		id: "event-horizon",
		kind: "cosmic-anomaly",
		name: "Event Horizon",
		icon: "black-hole",
		effect: { kind: "trap" },
	},
	{
		id: "navigation-uplink",
		kind: "cosmic-anomaly",
		name: "Navigation Uplink",
		icon: "navigation",
		effect: { kind: "move-to", position: 0 },
	},
	{
		id: "debris-shield",
		kind: "cosmic-anomaly",
		name: "Debris Shield",
		icon: "debris",
		effect: { kind: "credits", amount: -30 },
	},
	{
		id: "ion-storm",
		kind: "cosmic-anomaly",
		name: "Ion Storm",
		icon: "ion",
		effect: { kind: "credits", amount: 50 },
	},
	{
		id: "singularity",
		kind: "cosmic-anomaly",
		name: "Singularity",
		icon: "singularity",
		effect: { kind: "per-outpost", amount: -15 },
	},
	{
		id: "slipstream",
		kind: "cosmic-anomaly",
		name: "Slipstream",
		icon: "slipstream",
		effect: { kind: "move", distance: 4 },
	},
	{
		id: "warp-gate",
		kind: "cosmic-anomaly",
		name: "Warp Gate",
		icon: "gate",
		effect: { kind: "move-to", position: 21 },
	},
	{
		id: "mining-dividend",
		kind: "subspace-transmission",
		name: "Mining Dividend",
		icon: "transmission",
		effect: { kind: "credits", amount: 100 },
	},
	{
		id: "escape-thrusters",
		kind: "subspace-transmission",
		name: "Escape Thrusters",
		icon: "escape",
		effect: { kind: "escape" },
		keepable: true,
	},
	{
		id: "hull-repair",
		kind: "subspace-transmission",
		name: "Hull Repair",
		icon: "repair",
		effect: { kind: "credits", amount: -50 },
	},
	{
		id: "research-grant",
		kind: "subspace-transmission",
		name: "Research Grant",
		icon: "transmission",
		effect: { kind: "credits", amount: 60 },
	},
	{
		id: "orbital-sale",
		kind: "subspace-transmission",
		name: "Orbital Sale",
		icon: "credit",
		effect: { kind: "credits", amount: 40 },
	},
	{
		id: "fuel-rebate",
		kind: "subspace-transmission",
		name: "Fuel Rebate",
		icon: "credit",
		effect: { kind: "credits", amount: 25 },
	},
	{
		id: "system-uplink",
		kind: "subspace-transmission",
		name: "System Uplink",
		icon: "uplink",
		effect: { kind: "per-outpost", amount: 10 },
	},
	{
		id: "deep-space-loan",
		kind: "subspace-transmission",
		name: "Deep Space Loan",
		icon: "credit",
		effect: { kind: "credits", amount: 150 },
	},
	{
		id: "communications-array",
		kind: "subspace-transmission",
		name: "Communications Array",
		icon: "array",
		effect: { kind: "per-galaxy", amount: 15 },
	},
	{
		id: "telemetry-survey",
		kind: "subspace-transmission",
		name: "Telemetry Survey",
		icon: "transmission",
		effect: { kind: "credits", amount: 35 },
	},
	{
		id: "cargo-manifest",
		kind: "subspace-transmission",
		name: "Cargo Manifest",
		icon: "cargo",
		effect: { kind: "credits", amount: 80 },
	},
	{
		id: "emergency-reserve",
		kind: "subspace-transmission",
		name: "Emergency Reserve",
		icon: "credit",
		effect: { kind: "credits", amount: 20 },
	},
	{
		id: "interstellar-royalty",
		kind: "subspace-transmission",
		name: "Interstellar Royalty",
		icon: "royalty",
		effect: { kind: "per-galaxy", amount: 30 },
	},
	{
		id: "data-dividend",
		kind: "subspace-transmission",
		name: "Data Dividend",
		icon: "data",
		effect: { kind: "per-outpost", amount: 20 },
	},
] as const satisfies readonly CardDefinition[];

export function assertCardCatalog(catalog: readonly CardDefinition[] = CARD_CATALOG): void {
	const ids = new Set<string>();
	for (const card of catalog) {
		if (ids.has(card.id)) throw new RangeError(`Duplicate card id: ${card.id}`);
		ids.add(card.id);
		if (card.kind !== "cosmic-anomaly" && card.kind !== "subspace-transmission") {
			throw new RangeError(`Unknown card kind: ${String(card.kind)}`);
		}
		if (typeof card.name !== "string" || !card.name.trim()) {
			throw new RangeError(`Card ${card.id} needs a name`);
		}
		const effect = card.effect;
		if (
			(effect.kind === "credits" ||
				effect.kind === "per-outpost" ||
				effect.kind === "per-galaxy") &&
			(!Number.isInteger(effect.amount) || !Number.isFinite(effect.amount))
		) {
			throw new RangeError(`Card ${card.id} has an invalid credit amount`);
		}
		if (effect.kind === "move" && (!Number.isInteger(effect.distance) || effect.distance <= 0)) {
			throw new RangeError(`Card ${card.id} must move forward by a positive integer`);
		}
		if (
			effect.kind === "move-to" &&
			(!Number.isInteger(effect.position) || effect.position < 0 || effect.position >= BOARD_SIZE)
		) {
			throw new RangeError(`Card ${card.id} has an invalid destination`);
		}
		if (effect.kind === "escape" ? card.keepable !== true : card.keepable === true) {
			throw new RangeError(`Card ${card.id} has an invalid keepable flag`);
		}
	}
	for (const kind of ["cosmic-anomaly", "subspace-transmission"] as const) {
		const count = catalog.filter((card) => card.kind === kind).length;
		if (count < 12 || count > 16) throw new RangeError(`${kind} must contain 12–16 cards`);
	}
}

assertCardCatalog();

export function isCardId(value: unknown): value is CardId {
	return typeof value === "string" && CARD_CATALOG.some((card) => card.id === value);
}

export function cardById(cardId: CardId): CardDefinition {
	const card = CARD_CATALOG.find((candidate) => candidate.id === cardId);
	if (!card) throw new RangeError(`Unknown card: ${cardId}`);
	return card;
}

export function cardsForKind(kind: CardKind): readonly CardDefinition[] {
	return CARD_CATALOG.filter((card) => card.kind === kind);
}

export function shuffleItems<T>(items: readonly T[], random: RandomSource = () => 0): T[] {
	const shuffled = [...items];
	for (let index = shuffled.length - 1; index > 0; index -= 1) {
		const value = random();
		if (!Number.isFinite(value) || value < 0 || value >= 1) {
			throw new RangeError("Random source must return a value from 0 to less than 1");
		}
		const target = Math.floor(value * (index + 1));
		[shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
	}
	return shuffled;
}

export function createDecks(random: RandomSource = () => 0): Record<CardKind, DeckState> {
	return {
		"cosmic-anomaly": {
			draw: shuffleItems(
				cardsForKind("cosmic-anomaly").map((card) => card.id),
				random,
			),
			discard: [],
			nextDrawId: 0,
		},
		"subspace-transmission": {
			draw: shuffleItems(
				cardsForKind("subspace-transmission").map((card) => card.id),
				random,
			),
			discard: [],
			nextDrawId: 0,
		},
	};
}

export interface CardDraw {
	readonly state: GameState;
	readonly cardId: CardId;
	readonly drawId: number;
}

export function drawCard(
	state: GameState,
	kind: CardKind,
	random: RandomSource = () => 0,
	preferredCard?: CardId,
): CardDraw | null {
	const deck = state.decks[kind];
	let draw = [...deck.draw];
	let discard = [...deck.discard];
	if (draw.length === 0 && discard.length > 0) {
		draw = shuffleItems(discard, random);
		discard = [];
	}
	if (draw.length === 0) return null;
	const preferred =
		preferredCard && state.players.some((player) => player.heldCards.includes(preferredCard))
			? undefined
			: preferredCard;
	let cardId: CardId | undefined;
	if (preferred) {
		if (!draw.includes(preferred)) {
			throw new RangeError("Preferred card is not in the draw pile");
		}
		const drawIndex = draw.indexOf(preferred);
		draw.splice(drawIndex, 1);
		cardId = preferred;
	} else {
		cardId = draw.shift();
	}
	if (!cardId) return null;
	discard.push(cardId);
	const nextDeck: DeckState = {
		...deck,
		draw,
		discard,
		nextDrawId: deck.nextDrawId + 1,
	};
	return {
		state: { ...state, decks: { ...state.decks, [kind]: nextDeck } },
		cardId,
		drawId: nextDeck.nextDrawId,
	};
}

type CreditEffect = Extract<CardEffect, { kind: "credits" | "per-outpost" | "per-galaxy" }>;

export function creditEffectBasis(
	state: GameState,
	effect: CreditEffect,
	playerId: number,
): number {
	switch (effect.kind) {
		case "credits":
			return 1;
		case "per-outpost":
			return ownedOutpostCount(state, playerId);
		case "per-galaxy":
			return ownedGalaxyCount(state, playerId);
		default: {
			const _exhaustive: never = effect;
			throw new RangeError(`Unknown credit effect: ${String(_exhaustive)}`);
		}
	}
}

export function creditEffectAmount(
	state: GameState,
	effect: CreditEffect,
	playerId: number,
): number {
	return effect.amount * creditEffectBasis(state, effect, playerId);
}

export function cardEffectSummary(effect: CardEffect): string {
	switch (effect.kind) {
		case "credits":
			return effect.amount >= 0
				? `Collect ${effect.amount} CR`
				: `Pay ${Math.abs(effect.amount)} CR`;
		case "per-outpost":
			return effect.amount >= 0
				? `Collect ${effect.amount} CR per Outpost`
				: `Pay ${Math.abs(effect.amount)} CR per Outpost`;
		case "per-galaxy":
			return effect.amount >= 0
				? `Collect ${effect.amount} CR per Galaxy`
				: `Pay ${Math.abs(effect.amount)} CR per Galaxy`;
		case "move":
			return `Advance ${effect.distance} spaces`;
		case "move-to": {
			const destination = BOARD[effect.position];
			if (!destination || effect.position < 0 || effect.position >= BOARD_SIZE) {
				throw new RangeError("Card destination is outside the board");
			}
			return `Advance to ${destination.name}`;
		}
		case "trap":
			return "Move directly to the Black Hole";
		case "escape":
			return "Keep to escape the Black Hole free";
		default: {
			const _exhaustive: never = effect;
			throw new RangeError(`Unknown card effect: ${String(_exhaustive)}`);
		}
	}
}
