import type { CardDeck, CardId } from "./types";

export type CardIcon =
	| "zap"
	| "flame"
	| "orbit"
	| "sparkles"
	| "rocket"
	| "fuel"
	| "shield"
	| "wrench"
	| "pickaxe"
	| "radio"
	| "package"
	| "landmark"
	| "coins"
	| "telescope"
	| "sun"
	| "gauge"
	| "navigation"
	| "satellite"
	| "star";

export type CardEffect =
	| { kind: "credit"; amount: number }
	| { kind: "fee"; amount: number }
	| { kind: "per-level-fee"; perLevel: number }
	| { kind: "move-to"; spaceIndex: number }
	| { kind: "trap-black-hole" }
	| { kind: "thruster" };

export interface CardDefinition {
	id: CardId;
	deck: CardDeck;
	name: string;
	icon: CardIcon;
	effect: CardEffect;
	summary: string;
	flavor: string;
}

export const CARD_DECKS: readonly CardDeck[] = ["cosmic-anomaly", "subspace-transmission"];

export const DECK_LABELS: Record<CardDeck, string> = {
	"cosmic-anomaly": "Cosmic Anomaly",
	"subspace-transmission": "Subspace Transmission",
};

const COSMIC_ANOMALY_CARDS: readonly CardDefinition[] = [
	{
		id: "gravity-surge",
		deck: "cosmic-anomaly",
		name: "Gravity Surge",
		icon: "orbit",
		effect: { kind: "trap-black-hole" },
		summary: "Pulled directly into the Black Hole.",
		flavor: "The event horizon does not ask for permission.",
	},
	{
		id: "solar-flare",
		deck: "cosmic-anomaly",
		name: "Solar Flare",
		icon: "sun",
		effect: { kind: "per-level-fee", perLevel: 25 },
		summary: "Pay 25 CR for every Outpost level you own (a Starbase counts as 4).",
		flavor: "Every panel you bolted on is now a very bright liability.",
	},
	{
		id: "hyperjump",
		deck: "cosmic-anomaly",
		name: "Hyperjump",
		icon: "rocket",
		effect: { kind: "move-to", spaceIndex: 27 },
		summary: "Jump directly to The Moon and resolve that landing.",
		flavor: "Fold space, skip the queue, pay the rent.",
	},
	{
		id: "meteor-shower",
		deck: "cosmic-anomaly",
		name: "Meteor Shower",
		icon: "zap",
		effect: { kind: "fee", amount: 40 },
		summary: "Pay 40 CR for emergency hull repairs.",
		flavor: "Percussive maintenance, delivered at orbital velocity.",
	},
	{
		id: "cosmic-dust",
		deck: "cosmic-anomaly",
		name: "Cosmic Dust",
		icon: "sparkles",
		effect: { kind: "credit", amount: 30 },
		summary: "Collect 30 CR from drifting salvage.",
		flavor: "Yesterday's debris is today's microtransaction.",
	},
	{
		id: "debris-field",
		deck: "cosmic-anomaly",
		name: "Debris Field",
		icon: "shield",
		effect: { kind: "fee", amount: 60 },
		summary: "Pay 60 CR to clear the debris.",
		flavor: "A junkyard in orbit, and you just clipped the fence.",
	},
	{
		id: "rogue-planet",
		deck: "cosmic-anomaly",
		name: "Rogue Planet",
		icon: "landmark",
		effect: { kind: "credit", amount: 80 },
		summary: "Collect 80 CR from a survey claim.",
		flavor: "Uncharted, unclaimed, and briefly profitable.",
	},
	{
		id: "spatial-rift",
		deck: "cosmic-anomaly",
		name: "Spatial Rift",
		icon: "telescope",
		effect: { kind: "credit", amount: 45 },
		summary: "Collect 45 CR in anomaly data.",
		flavor: "The gap in space is worth more than the view.",
	},
	{
		id: "ion-storm",
		deck: "cosmic-anomaly",
		name: "Ion Storm",
		icon: "flame",
		effect: { kind: "fee", amount: 35 },
		summary: "Pay 35 CR to shield your ship.",
		flavor: "Charged particles make for expensive diagnostics.",
	},
	{
		id: "comet-tail",
		deck: "cosmic-anomaly",
		name: "Comet Tail",
		icon: "navigation",
		effect: { kind: "credit", amount: 55 },
		summary: "Collect 55 CR from comet ice.",
		flavor: "Ride the tail, skim the ice, bank the credits.",
	},
	{
		id: "supernova-glare",
		deck: "cosmic-anomaly",
		name: "Supernova Glare",
		icon: "sun",
		effect: { kind: "fee", amount: 70 },
		summary: "Pay 70 CR to recalibrate your sensors.",
		flavor: "For one blinding moment, every instrument needs a rebate.",
	},
	{
		id: "dark-matter-drift",
		deck: "cosmic-anomaly",
		name: "Dark Matter Drift",
		icon: "gauge",
		effect: { kind: "credit", amount: 65 },
		summary: "Collect 65 CR from dark-matter sampling.",
		flavor: "You cannot see it, but the invoice is very visible.",
	},
	{
		id: "asteroid-impact",
		deck: "cosmic-anomaly",
		name: "Asteroid Impact",
		icon: "satellite",
		effect: { kind: "fee", amount: 50 },
		summary: "Pay 50 CR for emergency hull repairs.",
		flavor: "A fist-sized rock with a very large deductible.",
	},
	{
		id: "solar-wind",
		deck: "cosmic-anomaly",
		name: "Solar Wind",
		icon: "sparkles",
		effect: { kind: "credit", amount: 40 },
		summary: "Collect 40 CR from solar energy skimming.",
		flavor: "Free fuel for anyone with the right sail.",
	},
];

const SUBSPACE_TRANSMISSION_CARDS: readonly CardDefinition[] = [
	{
		id: "mining-dividend",
		deck: "subspace-transmission",
		name: "Mining Dividend",
		icon: "pickaxe",
		effect: { kind: "credit", amount: 100 },
		summary: "Collect 100 CR in mining dividends.",
		flavor: "The belt pays out whether you are watching or not.",
	},
	{
		id: "escape-thrusters",
		deck: "subspace-transmission",
		name: "Escape Thrusters",
		icon: "rocket",
		effect: { kind: "thruster" },
		summary: "Keep this card to escape the Black Hole for free.",
		flavor: "One burn, zero fuel invoice.",
	},
	{
		id: "hull-repair",
		deck: "subspace-transmission",
		name: "Hull Repair",
		icon: "wrench",
		effect: { kind: "fee", amount: 50 },
		summary: "Pay 50 CR for dry-dock repairs.",
		flavor: "A quiet dock, a large wrench, a familiar bill.",
	},
	{
		id: "fuel-rebate",
		deck: "subspace-transmission",
		name: "Fuel Rebate",
		icon: "fuel",
		effect: { kind: "credit", amount: 60 },
		summary: "Collect 60 CR fuel rebate.",
		flavor: "The fuel co-operative remembers its friends.",
	},
	{
		id: "rare-ore",
		deck: "subspace-transmission",
		name: "Rare Ore Assay",
		icon: "pickaxe",
		effect: { kind: "credit", amount: 120 },
		summary: "Collect 120 CR from a rare-ore claim.",
		flavor: "One scan, one permit, one very agreeable price.",
	},
	{
		id: "navigation-grant",
		deck: "subspace-transmission",
		name: "Navigation Grant",
		icon: "navigation",
		effect: { kind: "credit", amount: 90 },
		summary: "Collect 90 CR for updating star charts.",
		flavor: "Chart a safe lane, collect a tidy subsidy.",
	},
	{
		id: "relay-fee",
		deck: "subspace-transmission",
		name: "Relay Fee",
		icon: "radio",
		effect: { kind: "fee", amount: 40 },
		summary: "Pay 40 CR to maintain subspace relays.",
		flavor: "Someone has to keep the gossip moving.",
	},
	{
		id: "salvage-rights",
		deck: "subspace-transmission",
		name: "Salvage Rights",
		icon: "package",
		effect: { kind: "credit", amount: 70 },
		summary: "Collect 70 CR in salvage rights.",
		flavor: "What the void leaves behind, you auction off.",
	},
	{
		id: "sensor-calibration",
		deck: "subspace-transmission",
		name: "Sensor Calibration",
		icon: "gauge",
		effect: { kind: "fee", amount: 30 },
		summary: "Pay 30 CR for sensor calibration.",
		flavor: "The readings were fine. The calibration is mandatory.",
	},
	{
		id: "cargo-manifest",
		deck: "subspace-transmission",
		name: "Cargo Manifest",
		icon: "package",
		effect: { kind: "credit", amount: 50 },
		summary: "Collect 50 CR from a routine cargo run.",
		flavor: "All boxes accounted for, all fees cleared.",
	},
	{
		id: "orbital-tax",
		deck: "subspace-transmission",
		name: "Orbital Tax",
		icon: "landmark",
		effect: { kind: "fee", amount: 65 },
		summary: "Pay 65 CR in orbital transit tax.",
		flavor: "The ring has a government, and it has paperwork.",
	},
	{
		id: "research-grant",
		deck: "subspace-transmission",
		name: "Research Grant",
		icon: "telescope",
		effect: { kind: "credit", amount: 110 },
		summary: "Collect 110 CR from a science grant.",
		flavor: "Publish enough papers and the credits follow.",
	},
	{
		id: "trade-convoy",
		deck: "subspace-transmission",
		name: "Trade Convoy",
		icon: "coins",
		effect: { kind: "credit", amount: 75 },
		summary: "Collect 75 CR from a trade convoy.",
		flavor: "A thin margin, multiplied across a very long route.",
	},
	{
		id: "ship-refit",
		deck: "subspace-transmission",
		name: "Starship Refit",
		icon: "wrench",
		effect: { kind: "fee", amount: 80 },
		summary: "Pay 80 CR for a starship refit.",
		flavor: "Every bolt is new. Every bolt is expensive.",
	},
];

export const CARD_DEFINITIONS: readonly CardDefinition[] = [
	...COSMIC_ANOMALY_CARDS,
	...SUBSPACE_TRANSMISSION_CARDS,
];

export const CARD_BY_ID: Record<string, CardDefinition> = Object.fromEntries(
	CARD_DEFINITIONS.map((card) => [card.id, card]),
);

export function cardsForDeck(deck: CardDeck): readonly CardDefinition[] {
	return CARD_DEFINITIONS.filter((card) => card.deck === deck);
}

export function getCard(cardId: CardId): CardDefinition | null {
	return CARD_BY_ID[cardId] ?? null;
}
