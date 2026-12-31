import type { HullClass } from "../../engine/types";

/**
 * Ring index → CSS grid coordinates for the reference 8×8 perimeter topology.
 * Clockwise: Earth (0) bottom-right → 7 bottom-left → 14 top-left → 21
 * top-right → back to 0. The rendered geometry adapts to the viewport
 * (stretched tracks / docked HUD); this mapping is the canonical placement.
 */
export interface GridPos {
	row: number;
	col: number;
}

export function ringToGrid(index: number): GridPos {
	const ring = ((index % 28) + 28) % 28;
	if (ring <= 7) return { row: 8, col: 8 - ring }; // bottom run, right → left
	if (ring <= 14) return { row: 15 - ring, col: 1 }; // left column, bottom → top
	if (ring <= 21) return { row: 1, col: ring - 13 }; // top run, left → right
	return { row: ring - 20, col: 8 }; // right column, top → bottom
}

/** Fleet livery identity per hull class (distinct from sector signal tokens). */
export interface FleetIdentity {
	color: string;
	glow: string;
	label: string;
}

export const FLEET: Record<HullClass, FleetIdentity> = {
	vanguard: { color: "#4be1ff", glow: "rgba(75, 225, 255, 0.55)", label: "Vanguard" },
	cassini: { color: "#ffb84d", glow: "rgba(255, 184, 77, 0.55)", label: "Cassini" },
	helios: { color: "#4fe3a5", glow: "rgba(79, 227, 165, 0.55)", label: "Helios" },
	aegis: { color: "#c59bff", glow: "rgba(197, 155, 255, 0.55)", label: "Aegis" },
};

/** Board chrome + tile split metrics — keep in sync with Board/Tile CSS. */
export const BOARD_METRICS = {
	border: 1,
	pad: 6,
	gap: 4,
	tracks: 8,
	/** Vertical split of a tile: ribbon / name body / 2×2 docking bay.
	 *  Mirrors the ribbon/body heights in Tile.svelte (dock takes the rest). */
	ribbonRatio: 0.2,
	bodyRatio: 0.34,
	dockRatio: 0.46,
} as const;

/**
 * Narrow-viewport (phone) tile metrics — keep in sync with the
 * `max-width: ${COMPACT_VIEWPORT_PX}px` media queries in Board/Tile CSS.
 * Slimmer chrome buys wider tiles; the ribbon/dock give height to the name
 * body so full tile names stay legible (never short-label truncation).
 */
export const COMPACT_TILE = {
	pad: 3,
	gap: 2,
	ribbonRatio: 0.14,
	bodyRatio: 0.52,
	dockRatio: 0.34,
} as const;

/** Viewport width (px) at which the compact tile metrics engage. Must match
 * the media queries in Board.svelte / Tile.svelte and the Board compact flag. */
export const COMPACT_VIEWPORT_PX = 540;
