/** Fleet hull definitions — view-layer only. Player index maps to a fixed livery. */
export interface HullDef {
	id: string;
	name: string;
	livery: string;
	callsign: string;
}

export const HULLS: HullDef[] = [
	{ id: "vanguard", name: "Vanguard", livery: "#4be1ff", callsign: "VANGUARD-1" },
	{ id: "cassini", name: "Cassini", livery: "#4fe3a5", callsign: "CASSINI-2" },
	{ id: "helios", name: "Helios", livery: "#ffb84d", callsign: "HELIOS-3" },
	{ id: "aegis", name: "Aegis", livery: "#c59bff", callsign: "AEGIS-4" },
];

export function hullFor(playerIndex: number): HullDef {
	const hull = HULLS[playerIndex % HULLS.length];
	if (hull === undefined) throw new RangeError(`No hull for player index ${playerIndex}`);
	return hull;
}
