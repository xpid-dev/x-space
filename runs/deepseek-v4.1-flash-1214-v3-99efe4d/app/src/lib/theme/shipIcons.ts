import { Orbit, Rocket, Satellite, Star } from "@lucide/svelte";
import type { ShipIcon } from "$lib/engine/types";

export const SHIP_ICON_COMPONENTS = {
	rocket: Rocket,
	satellite: Satellite,
	star: Star,
	orbit: Orbit,
} as const;

export function shipIconComponent(icon: ShipIcon | undefined) {
	return SHIP_ICON_COMPONENTS[icon ?? "rocket"] ?? Rocket;
}
