import type { HullClass } from "./engine/types";

/** Fleet identity per seat index; M3 extends this with names/colors/speeds. */
export const HULL_CATALOG: { hull: HullClass; livery: string }[] = [
	{ hull: "Vanguard", livery: "#4be1ff" },
	{ hull: "Cassini", livery: "#4fe3a5" },
	{ hull: "Helios", livery: "#ffb84d" },
	{ hull: "Aegis", livery: "#8f7bff" },
];
