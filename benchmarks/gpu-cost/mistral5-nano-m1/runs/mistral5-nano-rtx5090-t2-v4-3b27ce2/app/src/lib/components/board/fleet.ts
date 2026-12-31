import type { Hull } from "$lib/engine/types";

export const FLEET_COLORS = ["#4be1ff", "#ffb84d", "#ff5c77", "#8f7bff"] as const;
export const HULL_LABELS: Record<Hull, string> = {
	vanguard: "VANGUARD",
	cassini: "CASSINI",
	helios: "HELIOS",
	aegis: "AEGIS",
};

export function fleetColor(playerId: number): string {
	return FLEET_COLORS[playerId % FLEET_COLORS.length] ?? FLEET_COLORS[0];
}
