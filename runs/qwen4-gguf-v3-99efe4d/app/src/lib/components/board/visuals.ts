/**
 * View-layer palettes: ship colors, ship icons, and property color-group hues.
 * The engine stores opaque tokens only (Player.color / Player.icon); this is
 * the single place that turns them into pixels and components.
 */
import { Bot, Ghost, Orbit, Rocket, Satellite, Star } from "@lucide/svelte";
import type { Component } from "svelte";
import type { ColorGroupId } from "$lib/engine/types";

/** One neon hue per pilot — distinct in hue and lightness for legibility. */
export const SHIP_COLORS: readonly string[] = [
	"oklch(0.87 0.15 199)", // Nova — cyan
	"oklch(0.78 0.19 350)", // Orion — magenta
	"oklch(0.87 0.17 130)", // Lyra — lime
	"oklch(0.72 0.2 295)", // Vega — violet
];

/** Selectable ship icons (Setup screen); keys match Player.icon. */
export const SHIP_ICON_KEYS: readonly string[] = [
	"rocket",
	"satellite",
	"orbit",
	"ghost",
	"bot",
	"star",
];

const SHIP_ICONS: Record<string, Component> = {
	rocket: Rocket,
	satellite: Satellite,
	orbit: Orbit,
	ghost: Ghost,
	bot: Bot,
	star: Star,
};

/** Resolves a player's icon key to a component (empty/unknown → rocket). */
export function shipIcon(key: string): Component {
	return SHIP_ICONS[key] ?? Rocket;
}

/** Resolves a player's color token (empty → palette default by seat). */
export function shipColor(key: string, seat: number): string {
	return key !== "" ? key : (SHIP_COLORS[seat] ?? SHIP_COLORS[0]);
}

export const GROUP_COLORS: Record<ColorGroupId, string> = {
	innerRock: "oklch(0.76 0.13 75)",
	redFrontier: "oklch(0.68 0.2 28)",
	asteroidBelt: "oklch(0.74 0.07 105)",
	jovian: "oklch(0.77 0.14 55)",
	ringed: "oklch(0.84 0.13 95)",
	iceGiants: "oklch(0.81 0.11 212)",
	kuiperEdge: "oklch(0.7 0.16 320)",
	homeOrbit: "oklch(0.83 0.1 250)",
};

/** Display names for the 8 color pairs (dialogs, tooltips, legends). */
export const GROUP_LABELS: Record<ColorGroupId, string> = {
	innerRock: "Inner Rock",
	redFrontier: "Red Frontier",
	asteroidBelt: "Asteroid Belt",
	jovian: "Jovian System",
	ringed: "Ringed Sector",
	iceGiants: "Ice Giants",
	kuiperEdge: "Kuiper Edge",
	homeOrbit: "Home Orbit",
};
