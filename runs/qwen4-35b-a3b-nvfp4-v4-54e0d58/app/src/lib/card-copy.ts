import {
	Bomb,
	CloudLightning,
	Cog,
	Droplets,
	Flame,
	FlaskConical,
	Fuel,
	Gauge,
	Gem,
	Ghost,
	Joystick,
	Map as MapIcon,
	Moon,
	Navigation,
	Orbit,
	Package,
	Radar,
	Radiation,
	RadioTower,
	Recycle,
	Rewind,
	Rocket,
	Satellite,
	Siren,
	Skull,
	Sparkles,
	Star,
	Tornado,
	Truck,
	Users,
	Wind,
	Wrench,
	Zap,
} from "@lucide/svelte";
import { spaceAt } from "$lib/engine/board";
import type { CardDeck, CardEffect } from "$lib/engine/types";

/**
 * Single source of view-layer card copy: effect summaries, deck labels and
 * icon keys. The CardDialog, the activity log, and the Help screen all read
 * from here so no two surfaces can drift apart (docs/4-milestone-twists.md §3).
 */

export const DECK_LABELS: Readonly<Record<CardDeck, string>> = {
	anomaly: "Cosmic Anomaly",
	transmission: "Subspace Transmission",
};

/** Human summary of a card effect — used by the dialog, the log, and Help. */
export function describeEffect(effect: CardEffect): string {
	switch (effect.kind) {
		case "move": {
			const space = spaceAt(effect.to);
			return space.kind === "corner" && space.mechanic === "black-hole"
				? "Teleport into the Black Hole — you are trapped."
				: `Teleport to ${space.name}.`;
		}
		case "advance":
			return `Advance ${String(effect.steps)} spaces.`;
		case "back":
			return `Retreat ${String(effect.steps)} spaces.`;
		case "grant":
			return `Collect ${String(effect.amount)} cr.`;
		case "pay":
			return `Pay the bank ${String(effect.amount)} cr.`;
		case "pay-per-outpost":
			return `Pay ${String(effect.per)} cr for each Outpost you hold.`;
		case "escape-thruster":
			return "Keep this card. Spend it to escape the Black Hole — free.";
	}
}

/** Tone hint for log lines rendered from a card effect. */
export function effectTone(effect: CardEffect): "good" | "bad" | "info" {
	switch (effect.kind) {
		case "grant":
		case "escape-thruster":
			return "good";
		case "pay":
		case "pay-per-outpost":
			return "bad";
		case "move":
		case "advance":
		case "back":
			return "info";
	}
}

/** Ship icon set offered on the Setup screen (view-layer picks, index-stored). */
export const SHIP_ICONS: readonly (typeof Rocket)[] = [
	Rocket,
	Satellite,
	Navigation,
	Radar,
	Joystick,
	Ghost,
];

/** Card icon key → component. Keys come from the engine CardDef.icon field. */
export const CARD_ICONS: Readonly<Record<string, typeof Rocket>> = {
	orbit: Orbit,
	flame: Flame,
	zap: Zap,
	rewind: Rewind,
	"cloud-lightning": CloudLightning,
	star: Star,
	moon: Moon,
	wind: Wind,
	radiation: Radiation,
	tornado: Tornado,
	sparkles: Sparkles,
	gauge: Gauge,
	droplets: Droplets,
	bomb: Bomb,
	gem: Gem,
	rocket: Rocket,
	wrench: Wrench,
	truck: Truck,
	"flask-conical": FlaskConical,
	fuel: Fuel,
	"radio-tower": RadioTower,
	skull: Skull,
	map: MapIcon,
	package: Package,
	users: Users,
	cog: Cog,
	recycle: Recycle,
	siren: Siren,
};
