import type { Space } from "$lib/engine/types";

/** Tile copy is derived from canonical board metadata, never a second rule table. */
export function spaceReadout(space: Space): string {
	if (space.kind === "property" || space.kind === "galaxy") return `${space.price} CR`;
	if (space.kind === "card") return "DRAW CARD";
	switch (space.corner) {
		case "earth":
			return `+${space.grant} CR GRANT`;
		case "wormhole":
			return `WARP · ${space.warpDistance}`;
		case "black-hole":
			return `${space.fuelCost} CR ESCAPE`;
	}
}

export function earthGrant(space: Space): number {
	return space.kind === "corner" && space.corner === "earth" ? space.grant : 0;
}
