import { BLACK_HOLE_INDEX, WORMHOLE_ALPHA_INDEX } from "./movement";
import type { CardDeck, CardEffect, CardId } from "./types";

/**
 * The interstellar card registry (docs/4-milestone-twists.md §1): pure data,
 * no logic. Deck mechanics (shuffle/reshuffle/draw/apply) live in cards.ts;
 * this module only defines the 28 cards and the two deck compositions so the
 * data stays readable and the logic file stays under the LOC ceiling.
 *
 * Icon keys are view-layer strings (see src/lib/card-copy.ts) — the engine
 * never imports presentation.
 */

export interface CardDef {
	readonly id: CardId;
	readonly deck: CardDeck;
	readonly name: string;
	/** View-layer icon key (engine stays presentation-free). */
	readonly icon: string;
	readonly flavor: string;
	readonly effect: CardEffect;
}

/** The one keepable card in the game (Subspace Transmission). */
export const ESCAPE_THRUSTER_ID: CardId = "transmission-escape-thrusters";

export const CARDS: Readonly<Record<CardId, CardDef>> = {
	// ── Cosmic Anomaly: high-variance events ──────────────────────────────
	"anomaly-gravity-surge": {
		id: "anomaly-gravity-surge",
		deck: "anomaly",
		name: "Gravity Surge",
		icon: "orbit",
		flavor: "The board tilts — your ship slides into the event horizon.",
		effect: { kind: "move", to: BLACK_HOLE_INDEX },
	},
	"anomaly-solar-flare": {
		id: "anomaly-solar-flare",
		deck: "anomaly",
		name: "Solar Flare",
		icon: "flame",
		flavor: "An X-class flare scorches every outpost you hold.",
		effect: { kind: "pay-per-outpost", per: 25 },
	},
	"anomaly-hyperjump": {
		id: "anomaly-hyperjump",
		deck: "anomaly",
		name: "Hyperjump",
		icon: "zap",
		flavor: "FTL burn: you arrive at The Moon, uninvited.",
		effect: { kind: "move", to: 27 },
	},
	"anomaly-asteroid-field": {
		id: "anomaly-asteroid-field",
		deck: "anomaly",
		name: "Asteroid Field",
		icon: "rewind",
		flavor: "Belt debris forces a three-space retreat.",
		effect: { kind: "back", steps: 3 },
	},
	"anomaly-ion-storm": {
		id: "anomaly-ion-storm",
		deck: "anomaly",
		name: "Ion Storm",
		icon: "cloud-lightning",
		flavor: "Charged plasma fries your shields — pay for the repairs.",
		effect: { kind: "pay", amount: 75 },
	},
	"anomaly-stellar-nursery": {
		id: "anomaly-stellar-nursery",
		deck: "anomaly",
		name: "Stellar Nursery",
		icon: "star",
		flavor: "Harvest newborn starlight for 50 cr.",
		effect: { kind: "grant", amount: 50 },
	},
	"anomaly-dark-matter-drift": {
		id: "anomaly-dark-matter-drift",
		deck: "anomaly",
		name: "Dark Matter Drift",
		icon: "moon",
		flavor: "Invisible mass drags you five spaces back.",
		effect: { kind: "back", steps: 5 },
	},
	"anomaly-solar-sail": {
		id: "anomaly-solar-sail",
		deck: "anomaly",
		name: "Solar Sail",
		icon: "wind",
		flavor: "Ride the photon wind five spaces forward.",
		effect: { kind: "advance", steps: 5 },
	},
	"anomaly-radiation-belt": {
		id: "anomaly-radiation-belt",
		deck: "anomaly",
		name: "Radiation Belt",
		icon: "radiation",
		flavor: "Dosage limits exceeded: 150 cr in med-bay fees.",
		effect: { kind: "pay", amount: 150 },
	},
	"anomaly-unstable-rift": {
		id: "anomaly-unstable-rift",
		deck: "anomaly",
		name: "Unstable Rift",
		icon: "tornado",
		flavor: "A tear opens at Wormhole Alpha — and pulls you through.",
		effect: { kind: "move", to: WORMHOLE_ALPHA_INDEX },
	},
	"anomaly-supernova": {
		id: "anomaly-supernova",
		deck: "anomaly",
		name: "Supernova",
		icon: "sparkles",
		flavor: "Sell the supernova remnant to science for 120 cr.",
		effect: { kind: "grant", amount: 120 },
	},
	"anomaly-slingshot-burn": {
		id: "anomaly-slingshot-burn",
		deck: "anomaly",
		name: "Slingshot Burn",
		icon: "gauge",
		flavor: "Gravity-assist: eight spaces of free velocity.",
		effect: { kind: "advance", steps: 8 },
	},
	"anomaly-void-current": {
		id: "anomaly-void-current",
		deck: "anomaly",
		name: "Void Current",
		icon: "droplets",
		flavor: "A dark current shoves your ship four spaces back.",
		effect: { kind: "back", steps: 4 },
	},
	"anomaly-antimatter-cascade": {
		id: "anomaly-antimatter-cascade",
		deck: "anomaly",
		name: "Antimatter Cascade",
		icon: "bomb",
		flavor: "Containment failure. The bank bills you 200 cr.",
		effect: { kind: "pay", amount: 200 },
	},
	// ── Subspace Transmission: economy & utility events ──────────────────
	"transmission-mining-dividend": {
		id: "transmission-mining-dividend",
		deck: "transmission",
		name: "Mining Dividend",
		icon: "gem",
		flavor: "The belt pays out: +100 cr.",
		effect: { kind: "grant", amount: 100 },
	},
	[ESCAPE_THRUSTER_ID]: {
		id: ESCAPE_THRUSTER_ID,
		deck: "transmission",
		name: "Escape Thrusters",
		icon: "rocket",
		flavor: "Keep this card: escape the Black Hole free, once.",
		effect: { kind: "escape-thruster" },
	},
	"transmission-hull-repair": {
		id: "transmission-hull-repair",
		deck: "transmission",
		name: "Hull Repair",
		icon: "wrench",
		flavor: "Dents and scorch marks: 50 cr at the dockyard.",
		effect: { kind: "pay", amount: 50 },
	},
	"transmission-trade-convoy": {
		id: "transmission-trade-convoy",
		deck: "transmission",
		name: "Trade Convoy",
		icon: "truck",
		flavor: "Escort a passing convoy for +75 cr.",
		effect: { kind: "grant", amount: 75 },
	},
	"transmission-research-grant": {
		id: "transmission-research-grant",
		deck: "transmission",
		name: "Research Grant",
		icon: "flask-conical",
		flavor: "The Academy funds your weird science: +150 cr.",
		effect: { kind: "grant", amount: 150 },
	},
	"transmission-fuel-surcharge": {
		id: "transmission-fuel-surcharge",
		deck: "transmission",
		name: "Fuel Surcharge",
		icon: "fuel",
		flavor: "Refuel prices spike: 25 cr surcharge.",
		effect: { kind: "pay", amount: 25 },
	},
	"transmission-deep-space-relay": {
		id: "transmission-deep-space-relay",
		deck: "transmission",
		name: "Deep Space Relay",
		icon: "radio-tower",
		flavor: "License your relay bandwidth: +90 cr.",
		effect: { kind: "grant", amount: 90 },
	},
	"transmission-pirate-ransom": {
		id: "transmission-pirate-ransom",
		deck: "transmission",
		name: "Pirate Ransom",
		icon: "skull",
		flavor: "Belt pirates toll your hold: 120 cr.",
		effect: { kind: "pay", amount: 120 },
	},
	"transmission-stellar-cartography": {
		id: "transmission-stellar-cartography",
		deck: "transmission",
		name: "Stellar Cartography",
		icon: "map",
		flavor: "Sell improved star charts: +110 cr.",
		effect: { kind: "grant", amount: 110 },
	},
	"transmission-ionized-cargo": {
		id: "transmission-ionized-cargo",
		deck: "transmission",
		name: "Ionized Cargo",
		icon: "package",
		flavor: "Hazardous cargo fee: 65 cr.",
		effect: { kind: "pay", amount: 65 },
	},
	"transmission-colony-levy": {
		id: "transmission-colony-levy",
		deck: "transmission",
		name: "Colony Levy",
		icon: "users",
		flavor: "Collect per-capita dues from your colonies: +45 cr.",
		effect: { kind: "grant", amount: 45 },
	},
	"transmission-fleet-maintenance": {
		id: "transmission-fleet-maintenance",
		deck: "transmission",
		name: "Fleet Maintenance",
		icon: "cog",
		flavor: "Every outpost you hold needs 15 cr of upkeep.",
		effect: { kind: "pay-per-outpost", per: 15 },
	},
	"transmission-salvage-rights": {
		id: "transmission-salvage-rights",
		deck: "transmission",
		name: "Salvage Rights",
		icon: "recycle",
		flavor: "Claim salvage on a derelict hulk: +60 cr.",
		effect: { kind: "grant", amount: 60 },
	},
	"transmission-supply-drop": {
		id: "transmission-supply-drop",
		deck: "transmission",
		name: "Supply Drop",
		icon: "siren",
		flavor: "An orbital relief pod crashes nearby: +80 cr.",
		effect: { kind: "grant", amount: 80 },
	},
};

/** Deck composition order is irrelevant — piles are shuffled at createGame. */
export const ANOMALY_DECK: readonly CardId[] = Object.values(CARDS)
	.filter((c) => c.deck === "anomaly")
	.map((c) => c.id);
export const TRANSMISSION_DECK: readonly CardId[] = Object.values(CARDS)
	.filter((c) => c.deck === "transmission")
	.map((c) => c.id);
