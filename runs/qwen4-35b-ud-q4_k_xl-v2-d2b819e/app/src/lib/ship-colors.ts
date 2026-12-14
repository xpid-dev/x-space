/** Shared ship color theme — single source for tokens, panels, and setup. */
import type { ShipColorId } from "$lib/engine/types";

export interface ShipTheme {
	readonly label: string;
	/** Solid accent (CSS color). */
	readonly css: string;
	/** Soft glow for shadows/rings. */
	readonly glow: string;
}

export const SHIP_COLORS: Readonly<Record<ShipColorId, ShipTheme>> = {
	cyan: { label: "Cyan", css: "#22d3ee", glow: "rgba(34, 211, 238, 0.55)" },
	magenta: { label: "Magenta", css: "#f472b6", glow: "rgba(244, 114, 182, 0.55)" },
	amber: { label: "Amber", css: "#fbbf24", glow: "rgba(251, 191, 36, 0.55)" },
	lime: { label: "Lime", css: "#a3e635", glow: "rgba(163, 230, 53, 0.55)" },
};

/** Default hotseat roster: callsign + ship color per player slot. */
export const DEFAULT_ROSTER: ReadonlyArray<{ name: string; color: ShipColorId }> = [
	{ name: "Nova", color: "cyan" },
	{ name: "Vega", color: "magenta" },
	{ name: "Rigel", color: "amber" },
	{ name: "Lyra", color: "lime" },
];
