/**
 * Sector identity mapping (view layer): ring space → ribbon accent token and
 * readout copy. Keeps tile copy faithful to engine data without leaking CSS
 * concerns into the engine.
 */
import type { Space } from "../../engine/types";
import { pad2 } from "./geometry";

export function accentVar(space: Space): string {
	switch (space.kind) {
		case "earth":
			return "var(--corner-earth)";
		case "wormhole":
			return "var(--corner-wormhole)";
		case "blackhole":
			return "var(--corner-blackhole)";
		case "galaxy":
			return "var(--space-galaxy)";
		case "anomaly":
			return "var(--space-anomaly)";
		case "subspace":
			return "var(--space-subspace)";
		case "property":
			return `var(--sector-${space.colorGroup})`;
	}
}

/** Compact readout under the tile name (price / mechanic tag). */
export function readoutFor(space: Space): string {
	switch (space.kind) {
		case "property":
			return `${space.price} CR`;
		case "earth":
			return "GRANT +200";
		case "wormhole":
			return `WARP → ${pad2(space.target)}`;
		case "blackhole":
			return "EVENT HORIZON";
		case "galaxy":
			return "WARP GATE";
		case "anomaly":
			return "ANOMALY DECK";
		case "subspace":
			return "SUBSPACE DECK";
	}
}

/** Short tile label for tight viewports. */
export function shortName(space: Space): string {
	switch (space.kind) {
		case "earth":
			return "EARTH";
		case "wormhole":
			return space.index === 7 ? "ALPHA GATE" : "BETA GATE";
		case "blackhole":
			return "BLACK HOLE";
		case "anomaly":
			return "ANOMALY";
		case "subspace":
			return "SUBSPACE";
		case "galaxy":
		case "property":
			return space.name.toUpperCase();
	}
}
