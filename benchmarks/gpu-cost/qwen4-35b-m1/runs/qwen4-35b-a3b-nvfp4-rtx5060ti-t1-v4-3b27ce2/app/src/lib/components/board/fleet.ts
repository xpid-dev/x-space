/**
 * View-layer fleet configuration: livery colors and display names per hull.
 * The engine owns hull identity; the flight deck owns the paint.
 */

import type { ShipHull } from "$lib/engine/types";

export interface Livery {
	/** Primary hull paint. */
	color: string;
	/** Soft glow / trail tint. */
	glow: string;
	/** Dark outline tone for the silhouette stroke. */
	edge: string;
}

export const LIVERIES: Record<ShipHull, Livery> = {
	vanguard: { color: "#4be1ff", glow: "rgba(75, 225, 255, 0.55)", edge: "#0d3b4a" },
	cassini: { color: "#4fe3a5", glow: "rgba(79, 227, 165, 0.55)", edge: "#0d4432" },
	helios: { color: "#ffb84d", glow: "rgba(255, 184, 77, 0.55)", edge: "#4a3410" },
	aegis: { color: "#c59bff", glow: "rgba(197, 155, 255, 0.55)", edge: "#33205c" },
};

export function liveryOf(hull: ShipHull): Livery {
	return LIVERIES[hull];
}

/** Two-digit orbital index micro-label (00–27). */
export function orbitLabel(index: number): string {
	return index.toString().padStart(2, "0");
}
