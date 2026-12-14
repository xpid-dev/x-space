/**
 * Ship silhouette options — single source for the Setup screen picker, the
 * board tokens, and the player panels. The engine stores the id; the view
 * maps it to a Lucide component here so tokens can never drift from the
 * choice made at launch.
 */

import type { LucideIcon } from "@lucide/svelte";
import { Ghost, Orbit, Radar, Rocket, Satellite, Telescope } from "@lucide/svelte";
import type { ShipIconId } from "$lib/engine/types";

export interface ShipIconTheme {
	readonly label: string;
	readonly Icon: LucideIcon;
}

/** Every pickable silhouette, in picker order. */
export const SHIP_ICONS: Readonly<Record<ShipIconId, ShipIconTheme>> = {
	rocket: { label: "Rocket", Icon: Rocket },
	satellite: { label: "Satellite", Icon: Satellite },
	orbit: { label: "Orbiter", Icon: Orbit },
	radar: { label: "Radar", Icon: Radar },
	telescope: { label: "Telescope", Icon: Telescope },
	ghost: { label: "Phantom", Icon: Ghost },
};

/** All icon ids in picker order. */
export const SHIP_ICON_IDS: readonly ShipIconId[] = [
	"rocket",
	"satellite",
	"orbit",
	"radar",
	"telescope",
	"ghost",
];
