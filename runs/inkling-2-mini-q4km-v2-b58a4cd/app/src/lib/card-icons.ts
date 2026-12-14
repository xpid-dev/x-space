/**
 * Shared card-icon registry — the view-layer mapping from a card's string id
 * (`CardDef.icon`, stored in the pure engine) to a Lucide component.
 */
import {
	Antenna,
	Atom,
	BookOpen,
	Cloud,
	CloudLightning,
	Eclipse,
	Factory,
	Flame,
	Fuel,
	Hammer,
	HandCoins,
	type LucideIcon,
	Orbit,
	PackageOpen,
	Radio,
	RadioTower,
	Rocket,
	Satellite,
	ShipCargo,
	Sparkles,
	Star,
	Sun,
	Telescope,
	WavesHorizontal,
	Wind,
	Wrench,
} from "@lucide/svelte";

export const CARD_ICONS: Record<string, LucideIcon> = {
	eclipse: Eclipse,
	orbit: Orbit,
	wind: Wind,
	"waves-horizontal": WavesHorizontal,
	cloud: Cloud,
	sun: Sun,
	"cloud-lightning": CloudLightning,
	atom: Atom,
	flame: Flame,
	sparkles: Sparkles,
	"package-open": PackageOpen,
	star: Star,
	radio: Radio,
	"hand-coins": HandCoins,
	rocket: Rocket,
	wrench: Wrench,
	fuel: Fuel,
	telescope: Telescope,
	"book-open": BookOpen,
	"radio-tower": RadioTower,
	satellite: Satellite,
	hammer: Hammer,
	"ship-cargo": ShipCargo,
	antenna: Antenna,
	factory: Factory,
};

export function cardIcon(id: string | undefined | null): LucideIcon {
	return (id && CARD_ICONS[id]) || Sparkles;
}
