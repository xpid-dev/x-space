/**
 * Space Monopoly — interstellar card decks (docs/4-milestone-twists.md §1).
 *
 * Pure data + deck mechanics: the Cosmic Anomaly (high-variance flares) and Subspace
 * Transmission (economy & utility) decks, each 14 cards. Decks shuffle once per match
 * (injected `Rng`), draw from the front of the pile, and reshuffle their discard pile
 * when exhausted — a card never repeats within a cycle. Kept cards (Escape Thrusters)
 * leave the deck entirely and live in the owner's hand until spent.
 *
 * Effect application lives in ./actions.ts (resolveCard); this module owns deck state
 * transitions only, keeping movement.ts under the LOC ratchet.
 */
import type { CardDeck, CardDef, CardId, DeckPile, Rng } from "./types";

/** The keepable Escape Thrusters card — the only Subspace card that reaches a hand. */
export const ESCAPE_THRUSTERS_ID: CardId = "subspace-escape-thrusters";

/** Cosmic Anomaly — high-variance flares (orange deck). */
export const ANOMALY_CARDS: readonly CardDef[] = [
	{
		id: "anomaly-gravity-surge",
		deck: "anomaly",
		title: "Gravity Surge",
		summary: "Pulled off the chart — captured by the Black Hole's Event Horizon.",
		effect: { kind: "trap" },
	},
	{
		id: "anomaly-hyperjump",
		deck: "anomaly",
		title: "Hyperjump",
		summary: "Spool the FTL drive and jump straight to The Moon (Sector 27).",
		effect: { kind: "moveTo", index: 27 },
	},
	{
		id: "anomaly-solar-flare",
		deck: "anomaly",
		title: "Solar Flare",
		summary: "Radiation shielding bill — pay 25 CR per Outpost in your portfolio.",
		effect: { kind: "perOutpost", amount: 25 },
	},
	{
		id: "anomaly-ion-storm",
		deck: "anomaly",
		title: "Ion Storm",
		summary: "Charged particles scramble the systems — pay 100 CR in emergency repairs.",
		effect: { kind: "pay", amount: 100 },
	},
	{
		id: "anomaly-micrometeorite",
		deck: "anomaly",
		title: "Micrometeorite Swarm",
		summary: "Hull pitting across the belt — pay 55 CR for patch foam.",
		effect: { kind: "pay", amount: 55 },
	},
	{
		id: "anomaly-cosmic-ray",
		deck: "anomaly",
		title: "Cosmic Ray Surge",
		summary: "Instruments overload into pure data — collect 120 CR in telemetry bounties.",
		effect: { kind: "collect", amount: 120 },
	},
	{
		id: "anomaly-solar-wind",
		deck: "anomaly",
		title: "Solar Wind",
		summary: "Ride the flare front — advance 3 sectors along the ring.",
		effect: { kind: "moveSteps", steps: 3 },
	},
	{
		id: "anomaly-comet-tail",
		deck: "anomaly",
		title: "Comet Tail",
		summary: "Surf the ice grains — advance 5 sectors along the ring.",
		effect: { kind: "moveSteps", steps: 5 },
	},
	{
		id: "anomaly-radiation-squall",
		deck: "anomaly",
		title: "Radiation Squall",
		summary: "Shelter costs spike mid-pass — pay 75 CR.",
		effect: { kind: "pay", amount: 75 },
	},
	{
		id: "anomaly-antimatter-echo",
		deck: "anomaly",
		title: "Antimatter Echo",
		summary: "Salvage a dormant annihilation cache — collect 90 CR.",
		effect: { kind: "collect", amount: 90 },
	},
	{
		id: "anomaly-magnetar-pulse",
		deck: "anomaly",
		title: "Magnetar Pulse",
		summary: "A collapsing star's afterglow fries the capacitors — pay 150 CR.",
		effect: { kind: "pay", amount: 150 },
	},
	{
		id: "anomaly-nebula-drift",
		deck: "anomaly",
		title: "Nebula Drift",
		summary: "Currents drag you backward — retreat 3 sectors along the ring.",
		effect: { kind: "moveSteps", steps: -3 },
	},
	{
		id: "anomaly-quantum-wake",
		deck: "anomaly",
		title: "Quantum Wake",
		summary: "Sell the wake signature to surveyors — collect 60 CR.",
		effect: { kind: "collect", amount: 60 },
	},
	{
		id: "anomaly-gravity-well",
		deck: "anomaly",
		title: "Gravity Well Collapse",
		summary: "The chart folds — hauled back to Earth dock (Sector 00).",
		effect: { kind: "moveTo", index: 0 },
	},
];

/** Subspace Transmission — economy & utility (cyan deck). Exactly one keepable card. */
export const SUBSPACE_CARDS: readonly CardDef[] = [
	{
		id: "subspace-mining-dividend",
		deck: "subspace",
		title: "Mining Dividend",
		summary: "The belt pays out — collect 100 CR.",
		effect: { kind: "collect", amount: 100 },
	},
	{
		id: ESCAPE_THRUSTERS_ID,
		deck: "subspace",
		title: "Escape Thrusters",
		summary: "Keep this card. Spend it to break the Event Horizon lock for free.",
		effect: { kind: "keep" },
	},
	{
		id: "subspace-hull-repair",
		deck: "subspace",
		title: "Hull Repair",
		summary: "Drydock invoice arrives mid-flight — pay 50 CR.",
		effect: { kind: "pay", amount: 50 },
	},
	{
		id: "subspace-trade-convoy",
		deck: "subspace",
		title: "Trade Convoy",
		summary: "Escort duty pays the manifest — collect 150 CR.",
		effect: { kind: "collect", amount: 150 },
	},
	{
		id: "subspace-ionized-cargo",
		deck: "subspace",
		title: "Ionized Cargo",
		summary: "Sell the static-charged freight — collect 75 CR.",
		effect: { kind: "collect", amount: 75 },
	},
	{
		id: "subspace-refuel-discount",
		deck: "subspace",
		title: "Refueling Discount",
		summary: "Fleet-side fuel rebate — collect 40 CR.",
		effect: { kind: "collect", amount: 40 },
	},
	{
		id: "subspace-emergency-grant",
		deck: "subspace",
		title: "Emergency Grant",
		summary: "Command releases a reserve tranche — collect 200 CR.",
		effect: { kind: "collect", amount: 200 },
	},
	{
		id: "subspace-sensor-upgrade",
		deck: "subspace",
		title: "Sensor Upgrade",
		summary: "Mandatory array calibration — pay 60 CR.",
		effect: { kind: "pay", amount: 60 },
	},
	{
		id: "subspace-salvage-rights",
		deck: "subspace",
		title: "Salvage Rights",
		summary: "Claim a derelict hauler — collect 110 CR.",
		effect: { kind: "collect", amount: 110 },
	},
	{
		id: "subspace-deepspace-toll",
		deck: "subspace",
		title: "Deep-Space Toll",
		summary: "Lane authority taxes the transit — pay 90 CR.",
		effect: { kind: "pay", amount: 90 },
	},
	{
		id: "subspace-fleet-support",
		deck: "subspace",
		title: "Fleet Support",
		summary: "Wing commanders split a stipend — collect 130 CR.",
		effect: { kind: "collect", amount: 130 },
	},
	{
		id: "subspace-asteroid-bonus",
		deck: "subspace",
		title: "Asteroid Mining Bonus",
		summary: "Processing fee lands on your account — collect 30 CR.",
		effect: { kind: "collect", amount: 30 },
	},
	{
		id: "subspace-cryo-reserve",
		deck: "subspace",
		title: "Cryo Reserve",
		summary: "Thaw and sell surplus coolant — collect 85 CR.",
		effect: { kind: "collect", amount: 85 },
	},
	{
		id: "subspace-long-range-beacon",
		deck: "subspace",
		title: "Long-Range Beacon",
		summary: "Lock a navigation buoy — advance 2 sectors along the ring.",
		effect: { kind: "moveSteps", steps: 2 },
	},
];

const CARD_INDEX: ReadonlyMap<CardId, CardDef> = new Map(
	[...ANOMALY_CARDS, ...SUBSPACE_CARDS].map((card) => [card.id, card]),
);

/** Look up a card definition (throws on unknown ids — decks are closed vocabularies). */
export function cardDef(id: CardId): CardDef {
	const card = CARD_INDEX.get(id);
	if (!card) {
		throw new Error(`Unknown card id "${id}"`);
	}
	return card;
}

/** Fisher–Yates shuffle over a copy (the injected rng drives every swap). */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rng() * (i + 1));
		const a = out[i];
		const b = out[j];
		if (a === undefined || b === undefined) {
			throw new Error("shuffle invariant broken");
		}
		out[i] = b;
		out[j] = a;
	}
	return out;
}

/** Build both decks: each deck's ids shuffled once at match start (docs/4-milestone-twists.md). */
export function createDecks(rng: Rng): Record<CardDeck, DeckPile> {
	return {
		anomaly: {
			draw: shuffle(
				ANOMALY_CARDS.map((card) => card.id),
				rng,
			),
			discard: [],
		},
		subspace: {
			draw: shuffle(
				SUBSPACE_CARDS.map((card) => card.id),
				rng,
			),
			discard: [],
		},
	};
}

/**
 * Draw the front card of `deck`, reshuffling the discard pile into it when empty.
 * Returns the drawn id plus the updated deck record (pure — piles are copied).
 */
export function drawFromDeck(
	decks: Record<CardDeck, DeckPile>,
	deck: CardDeck,
	rng: Rng,
): { cardId: CardId; decks: Record<CardDeck, DeckPile> } {
	const pile = decks[deck];
	let draw = pile.draw;
	let discard = pile.discard;
	if (draw.length === 0) {
		if (discard.length === 0) {
			throw new Error(`${deck} deck exhausted with nothing to reshuffle`);
		}
		draw = shuffle(discard, rng);
		discard = [];
	}
	const [cardId, ...rest] = draw;
	if (cardId === undefined) {
		throw new Error(`${deck} draw pile corrupted`);
	}
	return {
		cardId,
		decks: { ...decks, [deck]: { draw: rest, discard } },
	};
}

/** Count a commander's built Outposts (Starbase counts as its 3 Outposts apex). */
export function countOutposts(
	ownership: Readonly<Record<number, { readonly ownerId: number; readonly outposts: number }>>,
	ownerId: number,
): number {
	let total = 0;
	for (const owned of Object.values(ownership)) {
		if (owned.ownerId === ownerId) {
			total += Math.min(owned.outposts, 3);
		}
	}
	return total;
}
