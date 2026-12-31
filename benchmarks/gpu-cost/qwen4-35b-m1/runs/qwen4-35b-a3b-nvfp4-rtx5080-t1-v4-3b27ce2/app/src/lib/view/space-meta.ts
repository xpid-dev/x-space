/**
 * Tile presentation metadata: sector ribbon color token + readout copy per
 * space kind. Pure functions over engine `Space` data.
 */

import {
	EARTH_GRANT_CR,
	FUEL_COST_CR,
	WORMHOLE_ALPHA_INDEX,
	WORMHOLE_BETA_INDEX,
} from "$lib/engine/board";
import type { Space } from "$lib/engine/types";

export function padIndex(index: number): string {
	return String(index).padStart(2, "0");
}

/** CSS variable carrying the space's signature ribbon color (DESIGN-BRIEF §2). */
export function ribbonVar(space: Space): string {
	switch (space.kind) {
		case "property":
			return `var(--sector-${space.sector})`;
		case "galaxy":
			return "var(--space-galaxy)";
		case "anomaly-card":
			return "var(--space-anomaly)";
		case "subspace-card":
			return "var(--space-subspace)";
		case "corner":
			switch (space.cornerId) {
				case "earth":
					return "var(--corner-earth)";
				case "wormhole-alpha":
				case "wormhole-beta":
					return "var(--corner-wormhole)";
				case "black-hole":
					return "var(--corner-blackhole)";
			}
			break;
	}
	// Exhaustiveness helper: every kind/cornerId is handled above.
	return "var(--border-strong)";
}

/** Price / readout line printed at the foot of each tile. */
export function tileReadout(space: Space): string {
	switch (space.kind) {
		case "property":
			return `${space.price} CR`;
		case "galaxy":
			return "GALAXY";
		case "anomaly-card":
			return "ANOMALY";
		case "subspace-card":
			return "SUBSPACE";
		case "corner":
			switch (space.cornerId) {
				case "earth":
					return `GRANT +${EARTH_GRANT_CR}`;
				case "wormhole-alpha":
					return `WARP → ${padIndex(WORMHOLE_BETA_INDEX)}`;
				case "wormhole-beta":
					return `WARP → ${padIndex(WORMHOLE_ALPHA_INDEX)}`;
				case "black-hole":
					return `BURN ${FUEL_COST_CR} CR`;
			}
			break;
	}
	return "";
}
