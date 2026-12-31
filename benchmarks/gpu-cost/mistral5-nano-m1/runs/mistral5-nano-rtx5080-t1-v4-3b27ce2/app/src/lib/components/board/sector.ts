import type { SectorKey } from "$lib/engine/types";

export function sectorColor(sector: SectorKey): string {
	switch (sector) {
		case "galaxy":
			return "var(--space-galaxy)";
		case "anomaly":
			return "var(--space-anomaly)";
		case "subspace":
			return "var(--space-subspace)";
		case "earth":
			return "var(--corner-earth)";
		case "wormhole":
			return "var(--corner-wormhole)";
		case "black-hole":
			return "var(--corner-blackhole)";
		case "inner-rock":
		case "red-frontier":
		case "asteroid-belt":
		case "jovian-system":
		case "ringed-sector":
		case "ice-giants":
		case "kuiper-edge":
		case "home-orbit":
			return `var(--sector-${sector})`;
	}
}
