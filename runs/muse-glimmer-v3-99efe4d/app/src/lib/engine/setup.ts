/** Player identity configuration & Fast-Pace Modifiers. Pure data — no Svelte/DOM imports. */

export type ShipIcon = "rocket" | "satellite" | "orbiter" | "comet" | "probe" | "starship";

export const SHIP_ICONS: readonly { id: ShipIcon; label: string; glyph: string }[] = [
	{ id: "rocket", label: "Rocket", glyph: "🚀" },
	{ id: "satellite", label: "Satellite", glyph: "🛰️" },
	{ id: "orbiter", label: "Orbiter", glyph: "🪐" },
	{ id: "comet", label: "Comet", glyph: "☄️" },
	{ id: "probe", label: "Probe", glyph: "🔭" },
	{ id: "starship", label: "Starship", glyph: "✦" },
];

export const SHIP_COLORS: readonly { id: string; label: string; hex: string }[] = [
	{ id: "cyan", label: "Cyan", hex: "#22d3ee" },
	{ id: "pink", label: "Pink", hex: "#f472b6" },
	{ id: "amber", label: "Amber", hex: "#fbbf24" },
	{ id: "lime", label: "Lime", hex: "#a3e635" },
	{ id: "violet", label: "Violet", hex: "#c084fc" },
	{ id: "red", label: "Crimson", hex: "#fb7185" },
];

export type ControllerType = "human" | "ai";

export type AiProfileId = "conservative" | "aggressive";

/**
 * AI strategy catalog — single source of truth for Setup labels,
 * Help copy, and `ai.ts` thresholds. `reserveCredits` is the cash the
 * AI keeps after a buy; `upgradeBuffer` is the cash that must remain
 * after building; `borderlineBand` is the ±credits window around the
 * reserve where the injected RNG breaks near-ties.
 */
export interface AiProfile {
	id: AiProfileId;
	label: string;
	description: string;
	reserveCredits: number;
	upgradeBuffer: number;
	borderlineBand: number;
}

export const AI_PROFILES: readonly AiProfile[] = [
	{
		id: "conservative",
		label: "Conservative",
		description:
			"Keeps a large cash reserve, buys cautiously, and pays Black Hole fuel only after a failed escape roll.",
		reserveCredits: 300,
		upgradeBuffer: 250,
		borderlineBand: 25,
	},
	{
		id: "aggressive",
		label: "Aggressive",
		description:
			"Spends down to a thin reserve, chases pair completions and Galaxies, and pays fuel to escape the Black Hole at once.",
		reserveCredits: 100,
		upgradeBuffer: 50,
		borderlineBand: 25,
	},
];

export function aiProfileById(id: AiProfileId | null | undefined): AiProfile {
	return AI_PROFILES.find((p) => p.id === id) ?? (AI_PROFILES[0] as AiProfile);
}

export interface PlayerConfig {
	name: string;
	color: string;
	icon: ShipIcon;
	controller: ControllerType;
	aiProfile: AiProfileId | null;
}

export interface GameModifiers {
	quickStart: boolean;
	turnLimit: boolean;
	hostileTakeover: boolean;
}

export interface GameOptions {
	/** Per-player identities; padded/truncated to `playerCount` by normalization. */
	players?: PlayerConfig[];
	modifiers?: Partial<GameModifiers>;
	/** Injectable RNG (defaults to Math.random) for Quick Start dealing and deck shuffles. */
	rng?: () => number;
}

export const DEFAULT_MODIFIERS: GameModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

const DEFAULT_IDENTITIES: readonly PlayerConfig[] = [
	{ name: "Nova", color: "#22d3ee", icon: "rocket", controller: "human", aiProfile: null },
	{ name: "Vega", color: "#f472b6", icon: "satellite", controller: "human", aiProfile: null },
	{ name: "Orion", color: "#fbbf24", icon: "orbiter", controller: "human", aiProfile: null },
	{ name: "Lyra", color: "#a3e635", icon: "comet", controller: "human", aiProfile: null },
];

export function defaultPlayerConfig(index: number): PlayerConfig {
	return { ...(DEFAULT_IDENTITIES[index % DEFAULT_IDENTITIES.length] ?? DEFAULT_IDENTITIES[0]) };
}

const MAX_NAME_LENGTH = 16;

function capName(name: string, suffix = ""): string {
	const room = MAX_NAME_LENGTH - suffix.length;
	return name.slice(0, Math.max(room, 0)) + suffix;
}

/**
 * Normalize raw player configs to exactly `playerCount` entries:
 * trim → cap at 16 chars → empty falls back to the default name →
 * case-insensitive dedupe by numeric suffix ("Nova 2") → unknown
 * color/icon fall back to the slot default. Extra entries are truncated,
 * missing entries are padded with defaults.
 */
export function normalizePlayerConfigs(
	configs: readonly PlayerConfig[] | undefined,
	playerCount: number,
): PlayerConfig[] {
	const used = new Set<string>();
	const out: PlayerConfig[] = [];
	for (let i = 0; i < playerCount; i++) {
		const fallback = defaultPlayerConfig(i);
		const raw = configs?.[i];
		let name = (raw?.name ?? "").trim();
		name = name.length > 0 ? name.slice(0, MAX_NAME_LENGTH) : fallback.name;
		if (used.has(name.toLowerCase())) {
			let n = 2;
			while (used.has(capName(name, ` ${n}`).toLowerCase())) n += 1;
			name = capName(name, ` ${n}`);
		}
		used.add(name.toLowerCase());
		const color = raw && SHIP_COLORS.some((c) => c.hex === raw.color) ? raw.color : fallback.color;
		const icon = raw && SHIP_ICONS.some((ic) => ic.id === raw.icon) ? raw.icon : fallback.icon;
		const controller: ControllerType = raw && raw.controller === "ai" ? "ai" : "human";
		const aiProfile: AiProfileId | null =
			controller === "ai"
				? AI_PROFILES.some((p) => p.id === raw?.aiProfile)
					? (raw?.aiProfile as AiProfileId)
					: "conservative"
				: null;
		out.push({ name, color, icon, controller, aiProfile });
	}
	return out;
}

export function normalizeModifiers(partial?: Partial<GameModifiers>): GameModifiers {
	return {
		quickStart: partial?.quickStart === true,
		turnLimit: partial?.turnLimit === true,
		hostileTakeover: partial?.hostileTakeover === true,
	};
}
