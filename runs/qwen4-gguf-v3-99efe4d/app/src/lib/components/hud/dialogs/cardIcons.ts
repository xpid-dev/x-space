/**
 * Card iconography: maps the engine's opaque `CardDef.icon` keys to lucide
 * components. The engine stays icon-agnostic; this view layer owns the pixels.
 */
import {
	Anchor,
	Atom,
	Bird,
	CloudLightning,
	Drill,
	Flame,
	Fuel,
	Gem,
	Landmark,
	Magnet,
	Moon,
	Orbit,
	Package,
	Pickaxe,
	Radiation,
	RadioTower,
	Receipt,
	Rocket,
	Sailboat,
	Shield,
	Sparkles,
	Star,
	Sun,
	Telescope,
	Truck,
	Umbrella,
	Wrench,
	Zap,
} from "@lucide/svelte";
import type { Component } from "svelte";

const CARD_ICONS: Record<string, Component> = {
	// Cosmic Anomaly
	atom: Atom,
	flame: Flame,
	zap: Zap,
	shield: Shield,
	gem: Gem,
	radiation: Radiation,
	sun: Sun,
	sailboat: Sailboat,
	sparkles: Sparkles,
	cloudLightning: CloudLightning,
	star: Star,
	orbit: Orbit,
	magnet: Magnet,
	moon: Moon,
	// Subspace Transmission
	rocket: Rocket,
	pickaxe: Pickaxe,
	wrench: Wrench,
	package: Package,
	truck: Truck,
	telescope: Telescope,
	fuel: Fuel,
	umbrella: Umbrella,
	drill: Drill,
	receipt: Receipt,
	radioTower: RadioTower,
	landmark: Landmark,
	anchor: Anchor,
	bird: Bird,
};

/** Resolves a card icon key to a component (unknown → sparkles). */
export function cardIcon(key: string): Component {
	return CARD_ICONS[key] ?? Sparkles;
}
