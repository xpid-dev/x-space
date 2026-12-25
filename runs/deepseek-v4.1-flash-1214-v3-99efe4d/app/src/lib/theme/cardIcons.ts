import {
	Coins,
	Flame,
	Fuel,
	Gauge,
	Landmark,
	Navigation,
	Orbit,
	Package,
	Pickaxe,
	RadioTower,
	Rocket,
	Satellite,
	Shield,
	Sparkles,
	Star,
	Sun,
	Telescope,
	Wrench,
	Zap,
} from "@lucide/svelte";
import type { CardIcon } from "$lib/engine/cards";

export const CARD_ICON_COMPONENTS = {
	zap: Zap,
	flame: Flame,
	orbit: Orbit,
	sparkles: Sparkles,
	rocket: Rocket,
	fuel: Fuel,
	shield: Shield,
	wrench: Wrench,
	pickaxe: Pickaxe,
	radio: RadioTower,
	package: Package,
	landmark: Landmark,
	coins: Coins,
	telescope: Telescope,
	sun: Sun,
	gauge: Gauge,
	navigation: Navigation,
	satellite: Satellite,
	star: Star,
} as const;

export function cardIconComponent(icon: CardIcon | undefined) {
	if (!icon) return Sparkles;
	return CARD_ICON_COMPONENTS[icon] ?? Sparkles;
}
