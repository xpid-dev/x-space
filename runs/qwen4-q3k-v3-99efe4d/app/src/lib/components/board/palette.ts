import {
	Anchor,
	CloudLightning,
	Coins,
	Flame,
	Fuel,
	Gem,
	Ghost,
	Orbit,
	Pickaxe,
	Radiation,
	RadioTower,
	Receipt,
	Rocket,
	Satellite,
	Shield,
	Sparkles,
	Star,
	Sun,
	Telescope,
	Tornado,
	Truck,
	Wind,
	Wrench,
	Zap,
} from "@lucide/svelte";
import type { Component } from "svelte";
import type { CardId, ColorGroup, CornerKind, Space } from "$lib/engine/types";
import { DEFAULT_SHIPS } from "$lib/engine/types";

/**
 * View-layer palette: ship identities and per-space accent colors.
 * Kept out of the engine — the engine carries opaque ship/card data only.
 */

export interface ShipDef {
	readonly id: number;
	readonly name: string;
	readonly color: string;
}

/** Hull colors offered in setup (the first four are the default crew). */
export const SHIP_COLORS: readonly string[] = [
	"#38bdf8",
	"#f472b6",
	"#a3e635",
	"#fbbf24",
	"#c084fc",
	"#34d399",
	"#fb923c",
	"#f87171",
];

/** Ship icon ids offered in setup (mapped to Lucide components below). */
export const SHIP_ICON_IDS: readonly string[] = [
	"rocket",
	"satellite",
	"orbit",
	"sparkles",
	"zap",
	"ghost",
];

const SHIP_ICONS: Readonly<Record<string, Component>> = {
	rocket: Rocket,
	satellite: Satellite,
	orbit: Orbit,
	sparkles: Sparkles,
	zap: Zap,
	ghost: Ghost,
};

/** Resolves a ship icon id to its Lucide component (unknown ids → rocket). */
export function shipIconFor(id: string): Component {
	return SHIP_ICONS[id] ?? Rocket;
}

/** Four unmistakable neon hulls for the hotseat crew (engine defaults). */
export const SHIPS: readonly ShipDef[] = DEFAULT_SHIPS.map((ship, i) => ({
	id: i,
	name: `Player ${i + 1}`,
	color: ship.color,
}));

export function shipFor(playerId: number): ShipDef {
	return SHIPS[playerId % SHIPS.length] as ShipDef;
}

/** Accent bars for the eight planet color groups. */
export const GROUP_ACCENTS: Record<ColorGroup, string> = {
	"inner-rock": "#94a3b8",
	"red-frontier": "#ff5d5d",
	"asteroid-belt": "#c98a4b",
	"jovian-system": "#ff9f43",
	"ringed-sector": "#ffd166",
	"ice-giants": "#4cc9f0",
	"kuiper-edge": "#b388ff",
	"home-orbit": "#5b8cff",
};

export const GALAXY_ACCENT = "#e879f9";
export const ANOMALY_ACCENT = "#fb7185";
export const TRANSMISSION_ACCENT = "#2dd4bf";

/** Per-card iconography for the draw dialog (unknown ids → sparkles). */
const CARD_ICONS: Readonly<Record<CardId, Component>> = {
	"gravity-surge": Tornado,
	"solar-flare": Sun,
	hyperjump: Rocket,
	"comet-ride": Sparkles,
	"ion-storm": CloudLightning,
	micrometeorites: Gem,
	"radiation-leak": Radiation,
	"stardust-windfall": Star,
	"wormhole-rift": Orbit,
	"solar-sail": Wind,
	"pirate-tithe": Coins,
	"quasar-backwash": Flame,
	"quiet-skies": Star,
	"mining-dividend": Pickaxe,
	"escape-thrusters-a": Flame,
	"escape-thrusters-b": Flame,
	"hull-repair": Wrench,
	"research-grant": Telescope,
	"fuel-subsidy": Fuel,
	"salvage-sale": Anchor,
	"trade-convoy": Truck,
	"insurance-payout": Shield,
	"relay-beacon": RadioTower,
	"gravity-assist": Orbit,
	"customs-inspection": Receipt,
	"dead-air": RadioTower,
};

/** Resolves a card id to its dialog icon component. */
export function cardIconFor(id: CardId): Component {
	return CARD_ICONS[id] ?? Sparkles;
}

export const CORNER_ACCENTS: Record<CornerKind, string> = {
	earth: "#4ade80",
	"wormhole-alpha": "#818cf8",
	"black-hole": "#fb923c",
	"wormhole-beta": "#818cf8",
};

/** Short flavor line for corner tiles (hidden on the smallest tiles). */
export const CORNER_SUBTITLES: Record<CornerKind, string> = {
	earth: "+200 CR pass or land",
	"wormhole-alpha": "warp → Wormhole Beta",
	"black-hole": "event horizon",
	"wormhole-beta": "warp → Wormhole Alpha +200 CR",
};

/** The accent color that belongs to a given space. */
export function accentFor(space: Space): string {
	switch (space.kind) {
		case "corner":
			return CORNER_ACCENTS[space.corner];
		case "property":
			return GROUP_ACCENTS[space.colorGroup];
		case "galaxy":
			return GALAXY_ACCENT;
		case "card":
			return space.deck === "anomaly" ? ANOMALY_ACCENT : TRANSMISSION_ACCENT;
	}
}
