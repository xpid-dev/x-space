import type { PlayerColor, PropertyGroup } from "$lib/engine/types";

/** Neon ink for each color-pair group on the board. */
export const GROUP_COLORS: Record<PropertyGroup, string> = {
	"inner-rock": "#fbbf24",
	"red-frontier": "#fb7185",
	"asteroid-belt": "#a78bfa",
	"jovian-system": "#fb923c",
	"ringed-sector": "#facc15",
	"ice-giants": "#38bdf8",
	"kuiper-edge": "#94a3b8",
	"home-orbit": "#34d399",
};

/** Ship colors; also used by the token sub-grid and player roster. */
export const PLAYER_HEX: Record<PlayerColor, string> = {
	cyan: "#22d3ee",
	magenta: "#f472b6",
	amber: "#fbbf24",
	lime: "#a3e635",
};

export const GALAXY_COLOR = "#c084fc";
export const CARD_COLOR = "#67e8f9";
export const CORNER_COLOR = "#f8fafc";
export const BLACK_HOLE_COLOR = "#f97316";

export function spaceColor(group: PropertyGroup | null, kind: string): string {
	if (group) return GROUP_COLORS[group];
	if (kind === "galaxy") return GALAXY_COLOR;
	if (kind === "card") return CARD_COLOR;
	return CORNER_COLOR;
}
