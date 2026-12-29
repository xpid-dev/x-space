import type { Space } from "$lib/engine/types";

/** View-layer band color per space kind/group (tiles + the Property Inspector share it). */
export function bandFor(space: Space): string {
	switch (space.kind) {
		case "property":
			return `var(--band-${space.colorGroup})`;
		case "galaxy":
			return "var(--band-galaxy)";
		case "card":
			return space.deck === "anomaly" ? "var(--band-anomaly)" : "var(--band-transmission)";
		case "corner":
			return "var(--band-corner)";
	}
}
