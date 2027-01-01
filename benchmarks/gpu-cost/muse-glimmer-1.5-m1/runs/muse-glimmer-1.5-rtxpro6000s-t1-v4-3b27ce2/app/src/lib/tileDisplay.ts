import type { Space } from "$lib/engine/types";

/**
 * Display copy for board tiles. On narrow (compact) tiles the name must fit
 * a 47px content column at 9px, so over-wide names use a curated `shortName`
 * (Messier designations for galaxies, the deck word for Subspace) and
 * readouts are compressed to ≤ 7 mono chars (7 × 6px = 42px at 10px). The
 * full name always stays in the tile's aria-label.
 */
export function displayName(space: Space, compact: boolean): string {
	if (compact && (space.kind === "galaxy" || space.kind === "card") && space.shortName) {
		return space.shortName;
	}
	return space.name;
}

export function tileReadout(space: Space, compact: boolean): string {
	if (space.kind === "property" || space.kind === "galaxy") return `${space.price} CR`;
	if (space.kind === "corner") {
		switch (space.corner) {
			case "earth":
				return "+200 CR";
			case "black-hole":
				return "TRAPPED";
			case "wormhole-alpha":
			case "wormhole-beta":
				return compact ? "WARP+14" : "WARP +14";
		}
	}
	if (space.deck === "anomaly") return "EVENT";
	return compact ? "PAYOUT" : "DIVIDEND";
}
