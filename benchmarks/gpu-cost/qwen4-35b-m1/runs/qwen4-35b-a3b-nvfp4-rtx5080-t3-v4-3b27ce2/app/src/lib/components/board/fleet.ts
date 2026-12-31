/**
 * Fleet roster (view layer): hull classes, callsigns, and livery colors for
 * the 2–4 hotseat seats. The engine stays identity-free; seats map by player id.
 */

export type HullId = "vanguard" | "cassini" | "helios" | "aegis";

export interface FleetSlot {
	id: number;
	callsign: string;
	hull: HullId;
	/** CSS color token for the ship livery. */
	color: string;
}

export const FLEET: readonly FleetSlot[] = [
	{ id: 0, callsign: "VANGUARD-1", hull: "vanguard", color: "var(--signal-ion)" },
	{ id: 1, callsign: "CASSINI-2", hull: "cassini", color: "var(--signal-mint)" },
	{ id: 2, callsign: "HELIOS-3", hull: "helios", color: "var(--signal-amber)" },
	{ id: 3, callsign: "AEGIS-4", hull: "aegis", color: "var(--signal-violet)" },
];

export function fleetFor(playerCount: number): readonly FleetSlot[] {
	return FLEET.slice(0, playerCount);
}

export function fleetSlot(playerId: number): FleetSlot {
	const slot = FLEET[playerId % FLEET.length];
	if (!slot) throw new Error(`fleetSlot: unknown player id ${playerId}`);
	return slot;
}
