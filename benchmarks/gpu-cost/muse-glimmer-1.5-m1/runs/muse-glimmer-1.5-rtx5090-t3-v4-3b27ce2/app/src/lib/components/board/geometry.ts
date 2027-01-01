/**
 * View-layer perimeter geometry. The ring always has 28 cells in an 8x8
 * perimeter (corners at 0/7/14/21 force 8 cells per side); adaptivity comes
 * from rectangular tiles stretching to fill the viewport, not from changing
 * the cell count. Index 0 is the bottom-right corner; play proceeds along
 * the bottom edge to the left, up the left edge, across the top, and down
 * the right edge.
 */
import type { Space } from "$lib/engine/types";

export interface GridCell {
	row: number; // 0 (top) .. 7 (bottom)
	col: number; // 0 (left) .. 7 (right)
}

export function cellForIndex(index: number): GridCell {
	if (index < 0 || index > 27) throw new RangeError(`index out of range: ${index}`);
	if (index <= 7) return { row: 7, col: 7 - index }; // bottom edge, right -> left
	if (index <= 13) return { row: 14 - index, col: 0 }; // left edge, bottom -> top
	if (index <= 21) return { row: 0, col: index - 14 }; // top edge, left -> right
	return { row: index - 21, col: 7 }; // right edge, top -> bottom
}

function cornerRibbon(corner: Space & { kind: "corner" }): string {
	switch (corner.corner) {
		case "earth":
			return "var(--corner-earth)";
		case "black-hole":
			return "var(--corner-blackhole)";
		case "wormhole-alpha":
		case "wormhole-beta":
			return "var(--corner-wormhole)";
	}
}

/** Sector color CSS variable for a tile's header ribbon. */
export function ribbonColor(space: Space): string {
	switch (space.kind) {
		case "property":
			return `var(--sector-${space.group})`;
		case "galaxy":
			return "var(--space-galaxy)";
		case "card":
			return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
		case "corner":
			return cornerRibbon(space);
	}
}

function cornerReadout(corner: Space & { kind: "corner" }): string {
	switch (corner.corner) {
		case "earth":
			return "+200 CR GRANT";
		case "black-hole":
			return "EVENT HORIZON";
		case "wormhole-alpha":
		case "wormhole-beta":
			return "WARP 14 SPACES";
	}
}

/** Tile readout under the name: price, or a special-space descriptor. */
export function tileReadout(space: Space): string {
	switch (space.kind) {
		case "property":
		case "galaxy":
			return `${space.price} CR`;
		case "card":
			return space.deck === "anomaly" ? "EVENT DECK" : "SIGNAL DECK";
		case "corner":
			return cornerReadout(space);
	}
}
