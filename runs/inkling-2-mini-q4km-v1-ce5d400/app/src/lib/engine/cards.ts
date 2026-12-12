/**
 * Interstellar Card Decks — pure TypeScript, no Svelte or DOM imports.
 *
 * Two decks, both shuffled, non-repeating discard/reshuffle cycles:
 * - Cosmic Anomaly (16 cards): high-variance cosmic events.
 * - Subspace Transmission (16 cards): economy & utility events, including
 *   keepable Escape Thrusters.
 *
 * The deck state lives in GameState (`decks`). Card effects are pure,
 * data-driven operations applied directly to a cloned GameState.
 */
import { BLACK_HOLE_INDEX, BOARD_SIZE, getSpace, SPACE_BY_INDEX } from "./board";
import type { CardDeckState, CardDecks, CardType, GameState, Player, Rng, Space } from "./types";
import { isGalaxy, isProperty } from "./types";

/* ------------------------------------------------------------------ */
/* Effect model                                                         */
/* ------------------------------------------------------------------ */

export type CardEffect =
	/** Pulled straight into the Black Hole. */
	| { kind: "transport-black-hole" }
	/** Advance directly to a space (The Moon, Space 27). */
	| { kind: "advance-to"; spaceIndex: number }
	/** Move forward/back N spaces (wrapping the ring). */
	| { kind: "move"; spaces: number }
	/** Pay an amount of credits (clamped at zero). */
	| { kind: "lose-credits"; amount: number }
	/** Collect an amount of credits. */
	| { kind: "gain-credits"; amount: number }
	/** Pay `amount` per owned upgrade (Outposts/Starbases) / Galaxy / space. */
	| { kind: "pay-per"; per: "upgrade" | "galaxy" | "space"; amount: number }
	/** Collect `amount` per owned upgrade / Galaxy / space. */
	| { kind: "gain-per"; per: "upgrade" | "galaxy" | "space"; amount: number }
	/** A keepable card: kept in hand instead of discarded. */
	| { kind: "keep-card" };

export interface CardDef {
	id: string;
	cardType: CardType;
	name: string;
	/** One-line summary of the effect, shown in the card dialog. */
	summary: string;
	effect: CardEffect;
	/** May be kept by the player (e.g. Escape Thrusters). */
	keepable?: boolean;
}

/* ------------------------------------------------------------------ */
/* Cosmic Anomaly — 16 cards                                            */
/* ------------------------------------------------------------------ */

export const COSMIC_ANOMALY_CARDS: readonly CardDef[] = [
	{
		id: "anomaly.gravity-surge",
		cardType: "cosmic-anomaly",
		name: "Gravity Surge",
		summary: "Warped straight into the Black Hole.",
		effect: { kind: "transport-black-hole" },
	},
	{
		id: "anomaly.solar-flare",
		cardType: "cosmic-anomaly",
		name: "Solar Flare",
		summary: "Pay 25 CR per Outpost/Starbase you own.",
		effect: { kind: "pay-per", per: "upgrade", amount: 25 },
	},
	{
		id: "anomaly.hyperjump",
		cardType: "cosmic-anomaly",
		name: "Hyperjump",
		summary: "Advance directly to The Moon (Space 27).",
		effect: { kind: "advance-to", spaceIndex: 27 },
	},
	{
		id: "anomaly.asteroid-field",
		cardType: "cosmic-anomaly",
		name: "Asteroid Field",
		summary: "Lose 40 CR to hull compensation.",
		effect: { kind: "lose-credits", amount: 40 },
	},
	{
		id: "anomaly.ion-storm",
		cardType: "cosmic-anomaly",
		name: "Ion Storm",
		summary: "Drift 3 spaces back.",
		effect: { kind: "move", spaces: -3 },
	},
	{
		id: "anomaly.void-rift",
		cardType: "cosmic-anomaly",
		name: "Void Rift",
		summary: "Lose 75 CR to drift-correction fuel.",
		effect: { kind: "lose-credits", amount: 75 },
	},
	{
		id: "anomaly.pulsar-pulse",
		cardType: "cosmic-anomaly",
		name: "Pulsar Pulse",
		summary: "Pay 20 CR per Galaxy you own.",
		effect: { kind: "pay-per", per: "galaxy", amount: 20 },
	},
	{
		id: "anomaly.comet-strike",
		cardType: "cosmic-anomaly",
		name: "Comet Strike",
		summary: "Lose 50 CR in damages.",
		effect: { kind: "lose-credits", amount: 50 },
	},
	{
		id: "anomaly.gravitational-lens",
		cardType: "cosmic-anomaly",
		name: "Gravitational Lens",
		summary: "Drift 2 spaces back.",
		effect: { kind: "move", spaces: -2 },
	},
	{
		id: "anomaly.cosmic-radiation",
		cardType: "cosmic-anomaly",
		name: "Cosmic Radiation",
		summary: "Pay 15 CR per space you own.",
		effect: { kind: "pay-per", per: "space", amount: 15 },
	},
	{
		id: "anomaly.micrometeorites",
		cardType: "cosmic-anomaly",
		name: "Micrometeorites",
		summary: "Lose 35 CR to plating repairs.",
		effect: { kind: "lose-credits", amount: 35 },
	},
	{
		id: "anomaly.star-collapse",
		cardType: "cosmic-anomaly",
		name: "Star Collapse",
		summary: "Lose 100 CR in starlight damages.",
		effect: { kind: "lose-credits", amount: 100 },
	},
	{
		id: "anomaly.dark-matter-leak",
		cardType: "cosmic-anomaly",
		name: "Dark Matter Leak",
		summary: "Lose 25 CR to stabilization.",
		effect: { kind: "lose-credits", amount: 25 },
	},
	{
		id: "anomaly.hypervelocity-debris",
		cardType: "cosmic-anomaly",
		name: "Hypervelocity Debris",
		summary: "Lose 45 CR in kinetic scuffs.",
		effect: { kind: "lose-credits", amount: 45 },
	},
	{
		id: "anomaly.nebula-oblivion",
		cardType: "cosmic-anomaly",
		name: "Nebula Oblivion",
		summary: "Drift 5 spaces back.",
		effect: { kind: "move", spaces: -5 },
	},
	{
		id: "anomaly.micro-gravity-drift",
		cardType: "cosmic-anomaly",
		name: "Micro-Gravity Drift",
		summary: "Drift 3 spaces forward.",
		effect: { kind: "move", spaces: 3 },
	},
] as const;

/* ------------------------------------------------------------------ */
/* Subspace Transmission — 16 cards                                     */
/* ------------------------------------------------------------------ */

export const SUBSPACE_TRANSMISSION_CARDS: readonly CardDef[] = [
	{
		id: "subspace.mining-dividend",
		cardType: "subspace-transmission",
		name: "Mining Dividend",
		summary: "Collect 100 CR.",
		effect: { kind: "gain-credits", amount: 100 },
	},
	{
		id: "subspace.escape-thrusters",
		cardType: "subspace-transmission",
		name: "Escape Thrusters",
		summary: "Keep this card — use it to escape the Black Hole for free.",
		effect: { kind: "keep-card" },
		keepable: true,
	},
	{
		id: "subspace.hull-repair",
		cardType: "subspace-transmission",
		name: "Hull Repair",
		summary: "Pay 50 CR in ship maintenance.",
		effect: { kind: "lose-credits", amount: 50 },
	},
	{
		id: "subspace.scientific-dividend",
		cardType: "subspace-transmission",
		name: "Scientific Dividend",
		summary: "Collect 60 CR.",
		effect: { kind: "gain-credits", amount: 60 },
	},
	{
		id: "subspace.fuel-cache",
		cardType: "subspace-transmission",
		name: "Fuel Cache",
		summary: "Collect 75 CR.",
		effect: { kind: "gain-credits", amount: 75 },
	},
	{
		id: "subspace.research-bonus",
		cardType: "subspace-transmission",
		name: "Research Bonus",
		summary: "Collect 40 CR per Galaxy you own.",
		effect: { kind: "gain-per", per: "galaxy", amount: 40 },
	},
	{
		id: "subspace.salvage-rights",
		cardType: "subspace-transmission",
		name: "Salvage Rights",
		summary: "Collect 30 CR per Outpost/Starbase you own.",
		effect: { kind: "gain-per", per: "upgrade", amount: 30 },
	},
	{
		id: "subspace.deep-field-echo",
		cardType: "subspace-transmission",
		name: "Deep-Field Echo",
		summary: "Collect 80 CR.",
		effect: { kind: "gain-credits", amount: 80 },
	},
	{
		id: "subspace.orbital-bailout",
		cardType: "subspace-transmission",
		name: "Orbital Bailout",
		summary: "Collect 120 CR.",
		effect: { kind: "gain-credits", amount: 120 },
	},
	{
		id: "subspace.signal-booster",
		cardType: "subspace-transmission",
		name: "Signal Booster",
		summary: "Collect 40 CR.",
		effect: { kind: "gain-credits", amount: 40 },
	},
	{
		id: "subspace.korvette-contract",
		cardType: "subspace-transmission",
		name: "Korvette Contract",
		summary: "Collect 90 CR.",
		effect: { kind: "gain-credits", amount: 90 },
	},
	{
		id: "subspace.data-harvest",
		cardType: "subspace-transmission",
		name: "Data Harvest",
		summary: "Collect 20 CR per space you own.",
		effect: { kind: "gain-per", per: "space", amount: 20 },
	},
	{
		id: "subspace.shield-calibration",
		cardType: "subspace-transmission",
		name: "Shield Calibration",
		summary: "Collect 35 CR.",
		effect: { kind: "gain-credits", amount: 35 },
	},
	{
		id: "subspace.astro-engineering-uplift",
		cardType: "subspace-transmission",
		name: "Astro-Engineering Uplift",
		summary: "Collect 45 CR.",
		effect: { kind: "gain-credits", amount: 45 },
	},
	{
		id: "subspace.lunar-courier-drop",
		cardType: "subspace-transmission",
		name: "Lunar Courier Drop",
		summary: "Collect 65 CR.",
		effect: { kind: "gain-credits", amount: 65 },
	},
	{
		id: "subspace.quantum-scanner",
		cardType: "subspace-transmission",
		name: "Quantum Scanner",
		summary: "Collect 55 CR.",
		effect: { kind: "gain-credits", amount: 55 },
	},
] as const;

export const ESCAPE_THRUSTERS_CARD_ID = "subspace.escape-thrusters";

const ALL_CARDS: readonly CardDef[] = [...COSMIC_ANOMALY_CARDS, ...SUBSPACE_TRANSMISSION_CARDS];
const CARD_BY_ID: ReadonlyMap<string, CardDef> = new Map(ALL_CARDS.map((c) => [c.id, c]));

export function getCardDef(id: string): CardDef {
	const def = CARD_BY_ID.get(id);
	if (!def) throw new Error(`Unknown card id: ${id}`);
	return def;
}

/* ------------------------------------------------------------------ */
/* Shuffling & cycling                                                  */
/* ------------------------------------------------------------------ */

/** Cryptographically-unspecified Fisher–Yates shuffle; `rng` is injectable. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
	const arr = [...items];
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(rng() * (i + 1));
		[arr[i], arr[j]] = [arr[j], arr[i]];
	}
	return arr;
}

export function createDecks(rng: Rng): CardDecks {
	return {
		"cosmic-anomaly": {
			drawPile: shuffle(
				COSMIC_ANOMALY_CARDS.map((c) => c.id),
				rng,
			),
			discardPile: [],
		},
		"subspace-transmission": {
			drawPile: shuffle(
				SUBSPACE_TRANSMISSION_CARDS.map((c) => c.id),
				rng,
			),
			discardPile: [],
		},
	};
}

/**
 * Draw the top card from a deck. Non-repeating: each deck yields every card
 * exactly once per cycle before its discard pile is reshuffled.
 *
 * Throws when both piles are empty (every card has been kept by a player).
 */
export function drawCard(deck: CardDeckState, rng: Rng): { cardId: string; deck: CardDeckState } {
	let { drawPile, discardPile } = deck;
	if (drawPile.length === 0) {
		if (discardPile.length === 0) throw new Error("Deck and discard pile are empty");
		drawPile = shuffle(discardPile, rng);
		discardPile = [];
	}
	const cardId = drawPile[drawPile.length - 1];
	return { cardId, deck: { drawPile: drawPile.slice(0, -1), discardPile } };
}

/** Move a drawn card into the discard pile (it will reappear on reshuffle). */
export function discardCard(deck: CardDeckState, cardId: string): CardDeckState {
	return { drawPile: deck.drawPile, discardPile: [...deck.discardPile, cardId] };
}

/* ------------------------------------------------------------------ */
/* Effect application                                                   */
/* ------------------------------------------------------------------ */

function ownedSpacesOf(state: GameState, playerId: number): Space[] {
	return SPACE_BY_INDEX.filter((s) => {
		if (!isProperty(s) && !isGalaxy(s)) return false;
		const own = state.properties[s.index];
		return !!own && own.ownerId === playerId && !own.mortgaged;
	});
}

function upgradesOwnedOf(state: GameState, playerId: number): number {
	return SPACE_BY_INDEX.reduce((total, s) => {
		const own = state.properties[s.index];
		if (!own || own.ownerId !== playerId) return total;
		return total + own.upgrades;
	}, 0);
}

function galaxiesOwnedOf(state: GameState, playerId: number): number {
	return SPACE_BY_INDEX.filter((s) => {
		if (!isGalaxy(s)) return false;
		const own = state.properties[s.index];
		return !!own && own.ownerId === playerId && !own.mortgaged;
	}).length;
}

function plural(n: number, singular: string, pluralForm?: string): string {
	return n === 1 ? `${n} ${singular}` : `${n} ${pluralForm ?? `${singular}s`}`;
}

/**
 * Apply a card's effect to the given (already-cloned) players.
 * Reads ownership from `state` (not cloned) and mutates `players[playerIndex]`
 * in place; every transfer and movement is narrated via `texts`.
 */
export function applyCardEffect(
	state: GameState,
	players: Player[],
	playerIndex: number,
	def: CardDef,
	texts: string[],
): void {
	const player = players[playerIndex];
	if (!player) throw new Error("No active player");
	const eff = def.effect;

	switch (eff.kind) {
		case "transport-black-hole": {
			const target = getSpace(BLACK_HOLE_INDEX);
			player.position = BLACK_HOLE_INDEX;
			player.inBlackHole = true;
			player.blackHoleTurns = 0;
			texts.push(`${player.name} was pulled straight into ${target.name}.`);
			break;
		}
		case "advance-to": {
			const target = getSpace(eff.spaceIndex);
			player.position = eff.spaceIndex;
			texts.push(`${player.name} advanced to ${target.name}.`);
			break;
		}
		case "move": {
			const delta = eff.spaces;
			const raw = player.position + delta;
			const newPos = ((raw % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
			player.position = newPos;
			const direction = delta >= 0 ? "advanced" : "slid back";
			texts.push(
				`${player.name} ${direction} ${Math.abs(delta)} ${Math.abs(delta) === 1 ? "space" : "spaces"}.`,
			);
			break;
		}
		case "lose-credits": {
			const lost = Math.min(player.credits, eff.amount);
			player.credits -= lost;
			texts.push(`${player.name} lost ${lost} CR to ${def.name}.`);
			break;
		}
		case "gain-credits": {
			player.credits += eff.amount;
			texts.push(`${player.name} collected ${eff.amount} CR (${def.name}).`);
			break;
		}
		case "pay-per": {
			const count = payPerCount(state, player.id, eff.per);
			const cost = count * eff.amount;
			const paid = Math.min(player.credits, cost);
			player.credits -= paid;
			texts.push(`${player.name} paid ${paid} CR to ${def.name} (${payPerLabel(eff.per, count)}).`);
			break;
		}
		case "gain-per": {
			const count = payPerCount(state, player.id, eff.per);
			const gain = count * eff.amount;
			player.credits += gain;
			texts.push(
				`${player.name} collected ${gain} CR (${payPerLabel(eff.per, count)}, ${def.name}).`,
			);
			break;
		}
		case "keep-card": {
			texts.push(`${player.name} received ${def.name} — kept in hand.`);
			break;
		}
	}
}

function payPerCount(
	state: GameState,
	playerId: number,
	per: "upgrade" | "galaxy" | "space",
): number {
	if (per === "upgrade") return upgradesOwnedOf(state, playerId);
	if (per === "galaxy") return galaxiesOwnedOf(state, playerId);
	return ownedSpacesOf(state, playerId).length;
}

function payPerLabel(per: "upgrade" | "galaxy" | "space", count: number): string {
	if (per === "upgrade") return plural(count, "upgrade");
	if (per === "galaxy") return plural(count, "galaxy", "galaxies");
	return plural(count, "space");
}
