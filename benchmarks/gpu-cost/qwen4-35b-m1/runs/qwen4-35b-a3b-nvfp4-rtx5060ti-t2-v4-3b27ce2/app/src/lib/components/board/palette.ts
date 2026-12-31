/**
 * Sector palette mapping — space/sector identity to the pre-wired CSS tokens
 * in src/app.css (docs/DESIGN-BRIEF.md §2). View layer only.
 */
import type { Space } from "$lib/engine/types";

export function sectorColorVar(space: Space): string {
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
		case "property": {
			switch (space.sector) {
				case "inner-rock":
					return "var(--sector-inner-rock)";
				case "red-frontier":
					return "var(--sector-red-frontier)";
				case "asteroid-belt":
					return "var(--sector-asteroid-belt)";
				case "jovian-system":
					return "var(--sector-jovian-system)";
				case "ringed-sector":
					return "var(--sector-ringed-sector)";
				case "ice-giants":
					return "var(--sector-ice-giants)";
				case "kuiper-edge":
					return "var(--sector-kuiper-edge)";
				case "home-orbit":
					return "var(--sector-home-orbit)";
				case null:
					return "var(--border-strong)";
			}
		}
	}
}

/** Fleet livery colors (4 distinct hull identities, DESIGN-BRIEF §4). */
export const LIVERY_VARS = [
	"var(--signal-ion)",
	"var(--signal-mint)",
	"var(--signal-amber)",
	"var(--signal-violet)",
] as const;
