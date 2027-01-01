/** Fleet hull catalogue — pure data shared by engine defaults and UI. No Svelte/DOM. */

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface Hull {
	id: HullId;
	name: string;
	/** Livery hex used for token tinting and seat accents. */
	color: string;
	/** CSS var name for the livery (used where a var is preferred). */
	colorVar: string;
	tagline: string;
}

export const HULLS: readonly Hull[] = [
	{
		id: "vanguard",
		name: "Vanguard",
		color: "#4be1ff",
		colorVar: "--signal-ion",
		tagline: "Delta-wing interceptor",
	},
	{
		id: "cassini",
		name: "Cassini",
		color: "#ffb84d",
		colorVar: "--signal-amber",
		tagline: "Dish-array deep-space probe",
	},
	{
		id: "helios",
		name: "Helios",
		color: "#4fe3a5",
		colorVar: "--signal-mint",
		tagline: "Twin-nacelle solar clipper",
	},
	{
		id: "aegis",
		name: "Aegis",
		color: "#8f7bff",
		colorVar: "--signal-violet",
		tagline: "Armored hexagonal cruiser",
	},
];

export function hullById(id: HullId): Hull {
	for (const hull of HULLS) {
		if (hull.id === id) return hull;
	}
	throw new RangeError(`Unknown hull: ${id}`);
}
