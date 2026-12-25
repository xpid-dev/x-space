import type { ColorGroup, Player, ShipColor } from "$lib/engine/types";

export const PLAYER_COLORS = ["#38bdf8", "#f472b6", "#fbbf24", "#34d399"] as const;

export const SHIP_COLOR_HEX: Record<ShipColor, string> = {
	sky: "#38bdf8",
	rose: "#f472b6",
	amber: "#fbbf24",
	emerald: "#34d399",
};

export const GROUP_COLORS: Record<ColorGroup, string> = {
	"inner-rock": "#f59e0b",
	"red-frontier": "#fb7185",
	"asteroid-belt": "#a3a3a3",
	"jovian-system": "#60a5fa",
	"ringed-sector": "#c084fc",
	"ice-giants": "#67e8f9",
	"kuiper-edge": "#818cf8",
	"home-orbit": "#fde047",
};

export function playerColor(playerId: number): string {
	return PLAYER_COLORS[playerId % PLAYER_COLORS.length] ?? "#38bdf8";
}

export function shipColorHex(color: ShipColor | undefined, fallbackId = 0): string {
	if (color && color in SHIP_COLOR_HEX) {
		return SHIP_COLOR_HEX[color];
	}
	return playerColor(fallbackId);
}

export function playerColorOf(
	player: Pick<Player, "color"> | null | undefined,
	fallbackId = 0,
): string {
	return shipColorHex(player?.color, fallbackId);
}
