/**
 * Shared ship-icon registry — one source of truth for the icons a ship can
 * wear. Keys are the icon ids stored in `PlayerState.icon`.
 */
import {
	Ghost,
	Globe,
	type LucideIcon,
	MoonStar,
	Orbit,
	Rocket,
	Satellite,
	SatelliteDish,
} from "@lucide/svelte";

export const SHIP_ICONS: Record<string, LucideIcon> = {
	rocket: Rocket,
	satellite: Satellite,
	"satellite-dish": SatelliteDish,
	orbit: Orbit,
	ghost: Ghost,
	"moon-star": MoonStar,
	globe: Globe,
};

export const DEFAULT_SHIP_ICON = "rocket";

export function shipIcon(id: string | undefined | null): LucideIcon {
	return (id && SHIP_ICONS[id]) || SHIP_ICONS[DEFAULT_SHIP_ICON];
}
