/**
 * Ship data: the paint jobs and hull silhouettes a crew can be configured with.
 *
 * This is the engine's copy of what the board *paints*, kept beside the rules for
 * the same reason the rent tables are: the tile, the marker and the setup screen
 * all read one table, so the board can never paint a ship the engine does not
 * know how to identify.
 */

import type { ShipClass, ShipHue } from "./types";

/** One ship class: a display name and a marker-sized silhouette. */
export interface ShipArt {
	readonly name: string;
	/** An SVG path inside a `0 0 16 16` box, stroked rather than filled. */
	readonly silhouette: string;
}

/** The four paint jobs, in seat order. */
export const SHIP_HUES: readonly ShipHue[] = ["ion", "plasma", "ember", "quartz"];

/** The four ship classes, in seat order. */
export const SHIP_CLASSES: readonly ShipClass[] = ["dart", "wraith", "sentinel", "rogue"];

/**
 * Silhouettes are painted inside the marker's circle, roughly eight pixels tall
 * on a phone, so each one is a single bold stroke that stays inside `2…14` on
 * both axes: a dart, a scythe, a hexagonal drone hull and a cargo sled.
 */
export const SHIPS: Readonly<Record<ShipClass, ShipArt>> = Object.freeze({
	dart: { name: "Dart", silhouette: "M8 1.6 12.2 14 8 11.2 3.8 14Z" },
	wraith: {
		name: "Wraith",
		silhouette: "M2.6 12.6C5.8 9.4 9.6 8 13.4 7.6M8.6 2.6 11.2 5.2 9.4 6.6",
	},
	sentinel: { name: "Sentinel", silhouette: "M8 1.8 13.4 5 13.4 11 8 14.2 2.6 11 2.6 5Z" },
	rogue: { name: "Rogue", silhouette: "M3.4 3.4H12.6V12.6H3.4ZM8 3.4V12.6M3.4 8H12.6" },
});

/** The four ranks the setup screen offers, in seat order. */
export const RANKS: readonly string[] = ["Captain", "Navigator", "Engineer", "Marine"];

/** The silhouette a crew wears, or `''` when the class is unknown. */
export function shipSilhouette(shipClass: ShipClass): string {
	return SHIPS[shipClass].silhouette;
}

/** The display name of a ship class (`"Dart"`, `"Wraith"`, …). */
export function shipClassName(shipClass: ShipClass): string {
	return SHIPS[shipClass].name;
}
