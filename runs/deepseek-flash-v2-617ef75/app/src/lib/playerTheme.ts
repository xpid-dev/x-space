import type { ShipIconId } from "$lib/engine/types";

export interface PlayerColor {
	readonly name: string;
	readonly hex: string;
	readonly glow: string;
	readonly ink: string;
}

export const PLAYER_COLORS: readonly PlayerColor[] = [
	{ name: "Ion Cyan", hex: "#22d3ee", glow: "rgba(34, 211, 238, 0.55)", ink: "#042f36" },
	{ name: "Nova Rose", hex: "#fb7185", glow: "rgba(251, 113, 133, 0.55)", ink: "#3f0a14" },
	{ name: "Solar Amber", hex: "#fbbf24", glow: "rgba(251, 191, 36, 0.55)", ink: "#3d2602" },
	{ name: "Violet Pulse", hex: "#a78bfa", glow: "rgba(167, 139, 250, 0.55)", ink: "#211347" },
];

export function playerColor(colorIndex: number): PlayerColor {
	return PLAYER_COLORS[colorIndex % PLAYER_COLORS.length] ?? PLAYER_COLORS[0];
}

export interface ShipIconOption {
	readonly id: ShipIconId;
	readonly name: string;
}

export const SHIP_ICONS: readonly ShipIconOption[] = [
	{ id: "rocket", name: "Rocket" },
	{ id: "satellite", name: "Satellite" },
	{ id: "telescope", name: "Telescope" },
	{ id: "orbit", name: "Orbit" },
];

export function shipIconName(id: ShipIconId): string {
	return SHIP_ICONS.find((option) => option.id === id)?.name ?? "Rocket";
}
