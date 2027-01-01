export interface Hull {
	name: string;
	/** Player livery color. */
	color: string;
	/** CSS variable for the livery (keeps SVG fills token-driven). */
	accent: string;
}

export const FLEET: readonly Hull[] = [
	{ name: "Vanguard", color: "#4be1ff", accent: "var(--signal-ion)" },
	{ name: "Cassini", color: "#4fe3a5", accent: "var(--signal-mint)" },
	{ name: "Helios", color: "#ffb84d", accent: "var(--signal-amber)" },
	{ name: "Aegis", color: "#8f7bff", accent: "var(--signal-violet)" },
];

export function hullFor(playerId: number): Hull {
	return FLEET[playerId % FLEET.length] as Hull;
}
