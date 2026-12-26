/** Cosmic Anomaly & Subspace Transmission deck definitions. Pure —
 *  no Svelte/DOM imports. Draw/apply logic lives in `cards.ts`. */

export type DeckId = "anomaly" | "transmission";

export type CardEffect =
	| { kind: "moveTo"; spaceIndex: number }
	| { kind: "moveForward"; spaces: number }
	| { kind: "collect"; amount: number }
	| { kind: "pay"; amount: number }
	| { kind: "payPerOutpost"; amountPer: number }
	| { kind: "keepable" };

export interface CardDefinition {
	id: string;
	deck: DeckId;
	title: string;
	flavor: string;
	/** Plain-language effect summary shown in the CardDialog and Help. */
	summary: string;
	keepable?: boolean;
	effect: CardEffect;
}

export interface DeckState {
	/** Top of the draw pile is the end of the array (pop). */
	draw: string[];
	discard: string[];
}

export const ESCAPE_THRUSTERS_ID = "escape-thrusters";
export const BLACK_HOLE_INDEX = 14;

const anomaly = (
	id: string,
	title: string,
	flavor: string,
	summary: string,
	effect: CardEffect,
): CardDefinition => ({ id, deck: "anomaly", title, flavor, summary, effect });

const transmission = (
	id: string,
	title: string,
	flavor: string,
	summary: string,
	effect: CardEffect,
	keepable = false,
): CardDefinition => ({ id, deck: "transmission", title, flavor, summary, effect, keepable });

export const ANOMALY_CARDS: readonly CardDefinition[] = [
	anomaly(
		"gravity-surge",
		"Gravity Surge",
		"The Black Hole flexes its grip.",
		"Move directly to the Black Hole (space 14).",
		{ kind: "moveTo", spaceIndex: 14 },
	),
	anomaly(
		"solar-flare",
		"Solar Flare",
		"Radiation fries every outpost generator.",
		"Pay ¢25 per Outpost tier you own.",
		{ kind: "payPerOutpost", amountPer: 25 },
	),
	anomaly(
		"hyperjump",
		"Hyperjump",
		"A stable fold-space window opens overhead.",
		"Advance directly to The Moon (space 27).",
		{ kind: "moveTo", spaceIndex: 27 },
	),
	anomaly(
		"asteroid-field",
		"Asteroid Field",
		"Hull dents everywhere. Repair crews bill you.",
		"Pay ¢60.",
		{ kind: "pay", amount: 60 },
	),
	anomaly(
		"warp-distortion",
		"Warp Distortion",
		"The field bends, then snaps forward.",
		"Move forward 6 spaces.",
		{ kind: "moveForward", spaces: 6 },
	),
	anomaly(
		"nebula-drift",
		"Nebula Drift",
		"Ionised gas slows the thrusters.",
		"Move forward 3 spaces.",
		{ kind: "moveForward", spaces: 3 },
	),
	anomaly(
		"rogue-comet",
		"Rogue Comet",
		"It caroms off your hull and you coast home.",
		"Move directly to Earth (space 0).",
		{ kind: "moveTo", spaceIndex: 0 },
	),
	anomaly(
		"gravitational-sling",
		"Gravitational Sling",
		"Mercury's pull slings you outward.",
		"Move forward 4 spaces.",
		{ kind: "moveForward", spaces: 4 },
	),
	anomaly(
		"solar-wind-tax",
		"Solar Wind Tax",
		"The Sun demands a toll for safe passage.",
		"Pay ¢40.",
		{ kind: "pay", amount: 40 },
	),
	anomaly(
		"dark-matter-pull",
		"Dark Matter Pull",
		"An invisible mass drags you toward the void.",
		"Move directly to the Black Hole (space 14).",
		{ kind: "moveTo", spaceIndex: 14 },
	),
	anomaly(
		"plasma-bloom",
		"Plasma Bloom",
		"A lucky bloom charges your capacitors.",
		"Collect ¢80.",
		{ kind: "collect", amount: 80 },
	),
	anomaly(
		"meteor-shower",
		"Meteor Shower",
		"Debris rips a thruster off — salvage crews charge you.",
		"Pay ¢30 per Outpost tier you own.",
		{ kind: "payPerOutpost", amountPer: 30 },
	),
	anomaly(
		"wormhole-resonance",
		"Wormhole Resonance",
		"Your hull sings in tune with the Alpha gate.",
		"Advance directly to Wormhole Beta (space 21).",
		{ kind: "moveTo", spaceIndex: 21 },
	),
	anomaly(
		"eclipse-shadow",
		"Eclipse Shadow",
		"Total darkness hides a cache of salvage.",
		"Collect ¢50.",
		{ kind: "collect", amount: 50 },
	),
];

export const TRANSMISSION_CARDS: readonly CardDefinition[] = [
	transmission(
		"mining-dividend",
		"Mining Dividend",
		"The asteroid lease pays out early.",
		"Collect ¢100.",
		{ kind: "collect", amount: 100 },
	),
	transmission(
		"escape-thrusters",
		"Escape Thrusters",
		"A keepable emergency burn, sealed in a crate.",
		"Keep this card. Use it automatically to escape the Black Hole free.",
		{ kind: "keepable" },
		true,
	),
	transmission("hull-repair", "Hull Repair", "Dockworkers patch your plating.", "Pay ¢50.", {
		kind: "pay",
		amount: 50,
	}),
	transmission("trade-fleet", "Trade Fleet", "A convoy docks and pays its dues.", "Collect ¢75.", {
		kind: "collect",
		amount: 75,
	}),
	transmission(
		"scientific-grant",
		"Scientific Grant",
		"Your survey data is worth a fortune.",
		"Collect ¢120.",
		{ kind: "collect", amount: 120 },
	),
	transmission(
		"supply-drop",
		"Supply Drop",
		"A friendly hauler drops off supplies.",
		"Collect ¢60.",
		{ kind: "collect", amount: 60 },
	),
	transmission(
		"fuel-surcharge",
		"Fuel Surcharge",
		"Refineries raise prices across the belt.",
		"Pay ¢45.",
		{ kind: "pay", amount: 45 },
	),
	transmission(
		"rapid-launch",
		"Rapid Launch",
		"Clearance granted — burn ahead.",
		"Move forward 5 spaces.",
		{ kind: "moveForward", spaces: 5 },
	),
	transmission(
		"orbital-tow",
		"Orbital Tow",
		"A tug hauls you to the bright side of the ring.",
		"Move directly to Earth (space 0).",
		{ kind: "moveTo", spaceIndex: 0 },
	),
	transmission(
		"insurance-payout",
		"Insurance Payout",
		"Your policy covers the last incident.",
		"Collect ¢90.",
		{ kind: "collect", amount: 90 },
	),
	transmission(
		"maintenance-fee",
		"Maintenance Fee",
		"Every dock charges its fee.",
		"Pay ¢35 per Outpost tier you own.",
		{ kind: "payPerOutpost", amountPer: 35 },
	),
	transmission(
		"moon-lottery",
		"Moon Lottery",
		"Your ticket hits the Home Orbit jackpot.",
		"Advance directly to The Moon (space 27).",
		{ kind: "moveTo", spaceIndex: 27 },
	),
	transmission(
		"resupply-cache",
		"Resupply Cache",
		"A forgotten cache surfaces from the ice.",
		"Collect ¢55.",
		{ kind: "collect", amount: 55 },
	),
	transmission(
		"emergency-tax",
		"Emergency Tax",
		"The council levies a sector-wide fee.",
		"Pay ¢70.",
		{ kind: "pay", amount: 70 },
	),
];

export const CARD_DECKS: Record<DeckId, readonly CardDefinition[]> = {
	anomaly: ANOMALY_CARDS,
	transmission: TRANSMISSION_CARDS,
};

export function cardById(id: string): CardDefinition {
	for (const deck of Object.values(CARD_DECKS)) {
		const found = deck.find((c) => c.id === id);
		if (found) return found;
	}
	throw new RangeError(`unknown card id: ${id}`);
}
