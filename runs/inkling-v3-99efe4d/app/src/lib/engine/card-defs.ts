/**
 * Cosmic Anomaly & Subspace Transmission — static card definitions.
 *
 * 14 cards per deck, ordered canonically (index = deck-slot). The deck
 * cycling logic lives in `cards.ts`; this module is pure data + the two
 * constructor helpers, imported by both `cards.ts` and tests.
 */

import { BLACK_HOLE_INDEX } from "./board";
import type { CardDef, CardEffect } from "./types";

const ANOMALY = (
	id: string,
	name: string,
	description: string,
	summary: string,
	icon: string,
	effect: CardEffect,
): CardDef => ({
	id,
	deck: "anomaly",
	name,
	description,
	summary,
	icon,
	effect,
});

const TRANSMISSION = (
	id: string,
	name: string,
	description: string,
	summary: string,
	icon: string,
	effect: CardEffect,
): CardDef => ({
	id,
	deck: "transmission",
	name,
	description,
	summary,
	icon,
	effect,
});

export const ANOMALY_CARDS: readonly CardDef[] = [
	ANOMALY(
		"gravity-surge",
		"Gravity Surge",
		"A crushing field drags your ship into the Event Horizon.",
		"Pulled directly into the Black Hole",
		"Eclipse",
		{ kind: "moveTo", target: BLACK_HOLE_INDEX },
	),
	ANOMALY(
		"solar-flare",
		"Solar Flare",
		"A superheated eruption scorches every Outpost you run.",
		"Pay 25 CR per Outpost",
		"Flame",
		{ kind: "payPerOutpost", per: 25 },
	),
	ANOMALY(
		"asteroid-field",
		"Asteroid Field",
		"A tumbling swarm of rock forces a retreat.",
		"Drift back 4 cells",
		"Mountain",
		{ kind: "moveBackCells", cells: 4 },
	),
	ANOMALY(
		"hyperjump",
		"Hyperjump",
		"A jump-gate tears open and hurls you toward the inner system.",
		"Advance to The Moon",
		"Rocket",
		{ kind: "moveTo", target: 27 },
	),
	ANOMALY(
		"meteor-shower",
		"Meteor Shower",
		"A rain of iron vents from the debris field.",
		"Pay 60 CR",
		"Sparkles",
		{ kind: "pay", credits: 60 },
	),
	ANOMALY(
		"warp-pulse",
		"Warp Pulse",
		"A surge of spacetime shoves your ship forward.",
		"Advance 4 cells",
		"Wind",
		{ kind: "advanceCells", cells: 4 },
	),
	ANOMALY(
		"ion-storm",
		"Ion Storm",
		"A charged wave fries the beacons of your Galaxies.",
		"Pay 30 CR per Galaxy",
		"Zap",
		{ kind: "payPerGalaxy", per: 30 },
	),
	ANOMALY(
		"dark-matter",
		"Dark Matter",
		"A void-like pull saps the warp drive.",
		"Pay 50 CR",
		"Orbit",
		{ kind: "pay", credits: 50 },
	),
	ANOMALY(
		"comet-strike",
		"Comet Strike",
		"An icy streak rakes the outline of every Outpost.",
		"Pay 15 CR per Outpost",
		"Star",
		{ kind: "payPerOutpost", per: 15 },
	),
	ANOMALY(
		"drifting-ice",
		"Drifting Ice",
		"A sheet of frigid debris bends your course.",
		"Drift back 2 cells",
		"Snowflake",
		{ kind: "moveBackCells", cells: 2 },
	),
	ANOMALY(
		"solar-storm",
		"Solar Storm",
		"A magnetic storm burns fuel cells at full tilt.",
		"Pay 90 CR",
		"Sun",
		{ kind: "pay", credits: 90 },
	),
	ANOMALY(
		"jumpgate-shift",
		"Jumpgate Shift",
		"A miscalibrated gate festoon hurls your ship ahead.",
		"Advance 2 cells",
		"Satellite",
		{ kind: "advanceCells", cells: 2 },
	),
	ANOMALY(
		"cosmic-cascade",
		"Cosmic Cascade",
		"A cascade of particles rattles the hull.",
		"Pay 35 CR",
		"Radiation",
		{ kind: "pay", credits: 35 },
	),
	ANOMALY(
		"heavy-comet",
		"Heavy Comet",
		"A dense body punches downward through the trajectory.",
		"Drift back 6 cells",
		"Atom",
		{ kind: "moveBackCells", cells: 6 },
	),
];

export const TRANSMISSION_CARDS: readonly CardDef[] = [
	TRANSMISSION(
		"mining-dividend",
		"Mining Dividend",
		"The mining combine wires a bounty of refined ore.",
		"Collect 100 CR",
		"Coins",
		{ kind: "gain", credits: 100 },
	),
	TRANSMISSION(
		"escape-thrusters",
		"Escape Thrusters",
		"A salvaged thruster rig — keep the card to exit the Black Hole free.",
		"Keep card — free Black Hole exit",
		"Shield",
		{ kind: "keep" },
	),
	TRANSMISSION(
		"hull-repair",
		"Hull Repair",
		"The crew stitches the plating with spare alloy.",
		"Pay 50 CR",
		"Wrench",
		{ kind: "pay", credits: 50 },
	),
	TRANSMISSION(
		"data-harvest",
		"Data Harvest",
		"A survey of a dozen beacons feeds the archive.",
		"Collect 60 CR",
		"Database",
		{ kind: "gain", credits: 60 },
	),
	TRANSMISSION(
		"repair-drones",
		"Repair Drones",
		"Drones swarm every Outpost to keep it running.",
		"Pay 10 CR per Outpost",
		"Bot",
		{ kind: "payPerOutpost", per: 10 },
	),
	TRANSMISSION(
		"scientific-grant",
		"Scientific Grant",
		"The Institute funds a bold new venture.",
		"Collect 150 CR",
		"Telescope",
		{ kind: "gain", credits: 150 },
	),
	TRANSMISSION(
		"shipment-bonus",
		"Shipment Bonus",
		"A cargo route lands ahead of schedule.",
		"Collect 40 CR",
		"Package",
		{ kind: "gain", credits: 40 },
	),
	TRANSMISSION(
		"graviton-flux",
		"Graviton Flux",
		"A graviton wave pushes your ship back.",
		"Drift back 3 cells",
		"Activity",
		{ kind: "moveBackCells", cells: 3 },
	),
	TRANSMISSION(
		"relay-surge",
		"Relay Surge",
		"A relay bounce gives the drive a nudge.",
		"Advance 3 cells",
		"Radio",
		{ kind: "advanceCells", cells: 3 },
	),
	TRANSMISSION(
		"probe-rover",
		"Probe Rover",
		"A courier drone returns with cargo and creds.",
		"Collect 80 CR",
		"Radar",
		{ kind: "gain", credits: 80 },
	),
	TRANSMISSION(
		"shield-recharge",
		"Shield Recharge",
		"Refilling the shield emitters costs fuel.",
		"Pay 20 CR",
		"ShieldCheck",
		{ kind: "pay", credits: 20 },
	),
	TRANSMISSION(
		"black-market-crystal",
		"Black Market Crystal",
		"A black-market deal floods the treasury.",
		"Collect 200 CR",
		"Gem",
		{ kind: "gain", credits: 200 },
	),
	TRANSMISSION(
		"fuel-station",
		"Fueling Station",
		"Fueling the rig for every Galaxy runs the meter up.",
		"Pay 20 CR per Galaxy",
		"Fuel",
		{ kind: "payPerGalaxy", per: 20 },
	),
	TRANSMISSION(
		"rescue-signal",
		"Rescue Signal",
		"A distress beacon is picked up and defanged.",
		"Collect 30 CR",
		"Antenna",
		{ kind: "gain", credits: 30 },
	),
];

export const CARDS_BY_DECK: Record<"anomaly" | "transmission", readonly CardDef[]> = {
	anomaly: ANOMALY_CARDS,
	transmission: TRANSMISSION_CARDS,
};
