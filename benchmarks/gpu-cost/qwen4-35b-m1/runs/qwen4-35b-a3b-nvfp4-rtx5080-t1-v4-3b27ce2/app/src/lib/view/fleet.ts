/**
 * Fleet hull classes (DESIGN-BRIEF §4): four distinct hull silhouettes,
 * one per seat. Livery colors come from the engine's DEFAULT_FLEET; hull
 * identity is seat-indexed (Milestone 3 adds custom icon selection).
 */

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface HullMeta {
	readonly id: HullId;
	readonly label: string;
	readonly blurb: string;
}

export const HULLS: readonly HullMeta[] = [
	{ id: "vanguard", label: "VANGUARD", blurb: "Delta-wing interceptor" },
	{ id: "cassini", label: "CASSINI", blurb: "Dish-array deep-space probe" },
	{ id: "helios", label: "HELIOS", blurb: "Twin-nacelle solar clipper" },
	{ id: "aegis", label: "AEGIS", blurb: "Armored hexagonal cruiser" },
];

export function hullForSeat(seat: number): HullMeta {
	const hull = HULLS.at(seat % HULLS.length);
	if (!hull) {
		throw new Error(`no hull class for seat ${seat}`);
	}
	return hull;
}
