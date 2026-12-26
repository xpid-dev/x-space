/**
 * View-layer player/card meta — colors, icons and lookup helpers.
 *
 * Colors and icons are NOT engine state (they are never persisted): the
 * engine owns `PlayerState` (name/position/credits/...) and the setup flow
 * owns the visual meta. `geometry.ts`'s PLAYER_COLORS remains the fallback
 * palette; the store carries the player's chosen values.
 */

import {
	Activity,
	Antenna,
	Atom,
	Bot,
	Coins,
	Database,
	Eclipse,
	Flame,
	Fuel,
	Gem,
	Mountain,
	Orbit,
	Package,
	Radar,
	Radiation,
	Radio,
	Rocket,
	Satellite,
	Shield,
	ShieldCheck,
	Snowflake,
	Sparkles,
	Star,
	Sun,
	Telescope,
	Wind,
	Wrench,
	Zap,
} from "@lucide/svelte";
import type { Component } from "svelte";

/** Default ship palette — index-aligned with the 2–4 player slots. */
export const SHIP_COLORS: readonly string[] = ["#22d3ee", "#fbbf24", "#34d399", "#f472b6"];

/** Ship icons offered in the Setup screen (key = engine-side icon name). */
export const SHIP_ICONS = ["Rocket", "Orbit", "Star", "Satellite", "Flame", "Sparkles"] as const;

const SHIP_ICON_COMPONENTS: Record<string, Component> = {
	Rocket,
	Orbit,
	Star,
	Satellite,
	Flame,
	Sparkles,
};

/** Non-ship icons used by the Interstellar Card Decks (engine stores icon names). */
const CARD_ICON_COMPONENTS: Record<string, Component> = {
	Eclipse,
	Flame,
	Mountain,
	Rocket,
	Sparkles,
	Wind,
	Zap,
	Orbit,
	Star,
	Snowflake,
	Sun,
	Satellite,
	Radiation,
	Atom,
	Coins,
	Shield,
	Wrench,
	Database,
	Bot,
	Telescope,
	Package,
	Activity,
	Radio,
	Radar,
	ShieldCheck,
	Gem,
	Fuel,
	Antenna,
};

export function getShipIcon(name: string): Component {
	return SHIP_ICON_COMPONENTS[name] ?? Rocket;
}

export function getCardIcon(name: string): Component {
	return CARD_ICON_COMPONENTS[name] ?? Sparkles;
}

export function defaultColorFor(id: number): string {
	return SHIP_COLORS[id % SHIP_COLORS.length];
}

/** Per-index default ship icons — distinct starting identities. */
export function defaultIconFor(id: number = 0): string {
	return SHIP_ICONS[id % SHIP_ICONS.length];
}
