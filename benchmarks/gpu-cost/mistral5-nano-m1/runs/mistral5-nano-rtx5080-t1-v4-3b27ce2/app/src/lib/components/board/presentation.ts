import { getWarpDestination } from "$lib/engine/board";
import { BLACK_HOLE_FUEL_COST, EARTH_GRANT, type Space } from "$lib/engine/types";
import { formatCredits, formatIndex } from "$lib/format";

export function getEarthGrantLabel(): string {
	return `+${formatCredits(EARTH_GRANT)}`;
}

/** Tile copy is derived from the same board and rule constants as the engine. */
export function getSpaceReadout(space: Space): string {
	if (space.kind === "property" || space.kind === "galaxy") {
		return formatCredits(space.price);
	}
	if (space.kind === "corner") {
		if (space.corner === "earth") return `${getEarthGrantLabel()} GRANT`;
		if (space.corner === "alpha" || space.corner === "beta") {
			return `WARP → ${formatIndex(getWarpDestination(space.index))}`;
		}
		return `${formatCredits(BLACK_HOLE_FUEL_COST)} ESCAPE`;
	}
	return space.deck === "anomaly" ? "EVENT DECK" : "SIGNAL DECK";
}
