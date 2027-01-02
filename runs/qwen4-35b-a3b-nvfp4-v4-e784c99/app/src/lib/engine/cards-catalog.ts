/**
 * Interstellar card catalog — pure data (docs/4-milestone-twists.md §1).
 * 14 Cosmic Anomaly + 14 Subspace Transmission cards (spec allows 12–16).
 * Effects are data only; the single interpreter lives in cards.ts.
 */
import type { CardDeck, CardDef } from "./types";

export const CARDS: readonly CardDef[] = [
	// ── Cosmic Anomaly — high-variance events ──────────────────────────
	{
		id: "gravity-surge",
		deck: "anomaly",
		title: "GRAVITY SURGE",
		dispatch: "Pulled directly into the Black Hole — no Mission Grant on the pull.",
		effect: { kind: "moveTo", tile: 14 },
	},
	{
		id: "hyperjump",
		deck: "anomaly",
		title: "HYPERJUMP",
		dispatch: "Spool the FTL core — jump straight to The Moon. Earth grant if you cross it.",
		effect: { kind: "advanceTo", tile: 27 },
	},
	{
		id: "comet-ride",
		deck: "anomaly",
		title: "COMET RIDE",
		dispatch: "Ride the coma — advance 4 sectors. Earth grant if you cross it.",
		effect: { kind: "advance", steps: 4 },
	},
	{
		id: "solar-wind",
		deck: "anomaly",
		title: "SOLAR WIND",
		dispatch: "Full sail — advance 5 sectors on the ion stream.",
		effect: { kind: "advance", steps: 5 },
	},
	{
		id: "ion-drift",
		deck: "anomaly",
		title: "ION DRIFT",
		dispatch: "Loose drift currents nudge the hull 2 sectors forward.",
		effect: { kind: "advance", steps: 2 },
	},
	{
		id: "debris-drag",
		deck: "anomaly",
		title: "DEBRIS DRAG",
		dispatch: "Scraped plating bleeds speed — drift back 2 sectors.",
		effect: { kind: "retreat", steps: 2 },
	},
	{
		id: "micrometeorite",
		deck: "anomaly",
		title: "MICROMETEORITE SWARM",
		dispatch: "The swarm shoves the hull back 3 sectors. No grant reversing past Earth.",
		effect: { kind: "retreat", steps: 3 },
	},
	{
		id: "solar-flare",
		deck: "anomaly",
		title: "SOLAR FLARE",
		dispatch: "Flare surge through the beacons — pay 25 CR per Outpost you hold.",
		effect: { kind: "payPerOutpost", rate: 25 },
	},
	{
		id: "pirate-ransom",
		deck: "anomaly",
		title: "PIRATE RANSOM",
		dispatch: "Raiders demand tithe — pay 15 CR per sector you hold.",
		effect: { kind: "payPerProperty", rate: 15 },
	},
	{
		id: "ion-storm",
		deck: "anomaly",
		title: "ION STORM",
		dispatch: "Batter the reserves — pay 75 CR for emergency shielding.",
		effect: { kind: "pay", amount: 75 },
	},
	{
		id: "radiation-leak",
		deck: "anomaly",
		title: "RADIATION LEAK",
		dispatch: "Seal the breach — pay 40 CR for coolant resupply.",
		effect: { kind: "pay", amount: 40 },
	},
	{
		id: "solar-sail",
		deck: "anomaly",
		title: "SOLAR SAIL",
		dispatch: "Free pressure on the sail — collect 60 CR in traced photons.",
		effect: { kind: "collect", amount: 60 },
	},
	{
		id: "salvage-bounty",
		deck: "anomaly",
		title: "SALVAGE BOUNTY",
		dispatch: "Tow a derelict hulk home — collect 110 CR salvage.",
		effect: { kind: "collect", amount: 110 },
	},
	{
		id: "station-grant",
		deck: "anomaly",
		title: "STATION GRANT",
		dispatch: "Waystation audit in your favour — collect 50 CR.",
		effect: { kind: "collect", amount: 50 },
	},
	// ── Subspace Transmission — economy & utility events ───────────────
	{
		id: "mining-dividend",
		deck: "transmission",
		title: "MINING DIVIDEND",
		dispatch: "Belt assay comes back rich — collect 100 CR.",
		effect: { kind: "collect", amount: 100 },
	},
	{
		id: "escape-thrusters",
		deck: "transmission",
		title: "ESCAPE THRUSTERS",
		dispatch: "Keep this card: fire it to exit the Black Hole free, no fuel burn.",
		effect: { kind: "keepThruster" },
	},
	{
		id: "hull-repair",
		deck: "transmission",
		title: "HULL REPAIR",
		dispatch: "Dockyard bill arrives — pay 50 CR for hull patches.",
		effect: { kind: "pay", amount: 50 },
	},
	{
		id: "science-grant",
		deck: "transmission",
		title: "SCIENCE GRANT",
		dispatch: "Survey data approved upstream — collect 75 CR.",
		effect: { kind: "collect", amount: 75 },
	},
	{
		id: "supply-drop",
		deck: "transmission",
		title: "SUPPLY DROP",
		dispatch: "A freighter misroutes crates your way — collect 60 CR.",
		effect: { kind: "collect", amount: 60 },
	},
	{
		id: "dock-fee",
		deck: "transmission",
		title: "RETROACTIVE DOCK FEE",
		dispatch: "Harbour authority fines a past mooring — pay 60 CR.",
		effect: { kind: "pay", amount: 60 },
	},
	{
		id: "solar-tax",
		deck: "transmission",
		title: "SOLAR TAX",
		dispatch: "Fusion output tithe — pay 30 CR.",
		effect: { kind: "pay", amount: 30 },
	},
	{
		id: "subspace-toll",
		deck: "transmission",
		title: "SUBSPACE TOLL",
		dispatch: "Relay transit dues — pay 10 CR per sector you hold.",
		effect: { kind: "payPerProperty", rate: 10 },
	},
	{
		id: "outpost-maintenance",
		deck: "transmission",
		title: "OUTPOST MAINTENANCE",
		dispatch: "Beacon upkeep invoice — pay 20 CR per Outpost you hold.",
		effect: { kind: "payPerOutpost", rate: 20 },
	},
	{
		id: "comet-sample",
		deck: "transmission",
		title: "COMET SAMPLE RUN",
		dispatch: "Chase the nucleus — advance 3 sectors with the sample.",
		effect: { kind: "advance", steps: 3 },
	},
	{
		id: "deep-space-relay",
		deck: "transmission",
		title: "DEEP SPACE RELAY",
		dispatch: "Ride the relay beam — advance 5 sectors.",
		effect: { kind: "advance", steps: 5 },
	},
	{
		id: "ion-headwind",
		deck: "transmission",
		title: "ION HEADWIND",
		dispatch: "The stream reverses — pushed back 2 sectors.",
		effect: { kind: "retreat", steps: 2 },
	},
	{
		id: "bounty-uplink",
		deck: "transmission",
		title: "BOUNTY UPLINK",
		dispatch: "An anonymous sponsor wires a bounty — collect 90 CR.",
		effect: { kind: "collect", amount: 90 },
	},
	{
		id: "refinery-share",
		deck: "transmission",
		title: "REFINERY SHARE",
		dispatch: "Your refinery slice clears — collect 120 CR.",
		effect: { kind: "collect", amount: 120 },
	},
] as const satisfies readonly CardDef[];
export const CARD_INDEX: Readonly<Record<string, CardDef>> = Object.fromEntries(
	CARDS.map((card) => [card.id, card]),
);

/** Canonical deck membership (order matters only for the initial shuffle). */
export const DECK_IDS: Readonly<Record<CardDeck, readonly string[]>> = {
	anomaly: CARDS.filter((c) => c.deck === "anomaly").map((c) => c.id),
	transmission: CARDS.filter((c) => c.deck === "transmission").map((c) => c.id),
};

for (const deck of Object.keys(DECK_IDS) as CardDeck[]) {
	const ids = DECK_IDS[deck];
	if (ids.length < 12 || ids.length > 16) {
		throw new Error(`Deck ${deck} must hold 12–16 cards (got ${ids.length})`);
	}
}

export function isCardId(value: unknown): value is string {
	return typeof value === "string" && value in CARD_INDEX;
}

export function getCard(id: string): CardDef {
	const card = CARD_INDEX[id];
	if (!card) throw new Error(`Unknown card id: ${id}`);
	return card;
}
