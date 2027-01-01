export type HullKind = "vanguard" | "cassini" | "helios" | "aegis";

export interface FleetSpec {
	name: string;
	hull: HullKind;
	/** Livery color (hex) used for SVG hull + active accents. */
	color: string;
}

export const FLEET: readonly FleetSpec[] = [
	{ name: "VANGUARD", hull: "vanguard", color: "#4be1ff" },
	{ name: "CASSINI", hull: "cassini", color: "#ffb84d" },
	{ name: "HELIOS", hull: "helios", color: "#4fe3a5" },
	{ name: "AEGIS", hull: "aegis", color: "#8f7bff" },
];

export function fleetFor(playerId: number): FleetSpec {
	return FLEET[playerId] ?? { name: "VANGUARD", hull: "vanguard" as const, color: "#4be1ff" };
}
