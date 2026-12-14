/**
 * Card iconography — maps the `icon` string carried by each CardDef to a
 * Lucide component. The engine stays icon-name-only (pure data); this view
 * module resolves the name, with a sparkle fallback so a renamed or new card
 * can never render blank.
 */

import type { LucideIcon } from "@lucide/svelte";
import {
	Atom,
	BatteryCharging,
	CloudLightning,
	Coins,
	Drone,
	Flame,
	Gauge,
	Gem,
	Ghost,
	HandCoins,
	Magnet,
	Navigation,
	Orbit,
	Radiation,
	RadioTower,
	Receipt,
	Rocket,
	SatelliteDish,
	Settings,
	Ship,
	Sparkles,
	Sun,
	SunMedium,
	Telescope,
	Waypoints,
	Wind,
	Wrench,
	Zap,
} from "@lucide/svelte";

const CARD_ICONS: Readonly<Record<string, LucideIcon>> = {
	orbit: Orbit,
	flame: Flame,
	zap: Zap,
	sparkles: Sparkles,
	radiation: Radiation,
	ghost: Ghost,
	sun: Sun,
	wind: Wind,
	atom: Atom,
	"cloud-lightning": CloudLightning,
	magnet: Magnet,
	"radio-tower": RadioTower,
	gem: Gem,
	"sun-medium": SunMedium,
	coins: Coins,
	rocket: Rocket,
	wrench: Wrench,
	telescope: Telescope,
	ship: Ship,
	"battery-charging": BatteryCharging,
	"satellite-dish": SatelliteDish,
	waypoints: Waypoints,
	receipt: Receipt,
	"hand-coins": HandCoins,
	navigation: Navigation,
	gauge: Gauge,
	settings: Settings,
	drone: Drone,
};

/** Resolve a card's icon name to a component (sparkle fallback). */
export function cardIcon(name: string): LucideIcon {
	return CARD_ICONS[name] ?? Sparkles;
}
