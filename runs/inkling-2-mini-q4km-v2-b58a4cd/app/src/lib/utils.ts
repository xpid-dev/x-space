import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
	return twMerge(clsx(inputs));
}

/** Shared per-player accent colors (positional fallback). */
export const PLAYER_COLORS = ["#38bdf8", "#fbbf24", "#f472b6", "#a3e635"] as const;

/**
 * Resolve the displayed color for a player: the custom color chosen at setup
 * when present, otherwise the positional palette fallback.
 */
export const playerColor = (id: number, customColor?: string | null): string =>
	customColor && customColor.length > 0 ? customColor : PLAYER_COLORS[id % PLAYER_COLORS.length];
