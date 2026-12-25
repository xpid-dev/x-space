import type {
	AiProfile,
	GameModifiers,
	PlayerSetup,
	SeatController,
	ShipColor,
	ShipIcon,
} from "./types";

export const SHIP_COLORS: readonly ShipColor[] = ["sky", "rose", "amber", "emerald"];

export const SHIP_COLOR_LABELS: Record<ShipColor, string> = {
	sky: "Ion Blue",
	rose: "Nebula Rose",
	amber: "Solar Amber",
	emerald: "Verdant Pulse",
};

export const SHIP_ICONS: readonly ShipIcon[] = ["rocket", "satellite", "star", "orbit"];

export const SHIP_ICON_LABELS: Record<ShipIcon, string> = {
	rocket: "Rocket",
	satellite: "Satellite",
	star: "Star",
	orbit: "Orbit",
};

export const DEFAULT_MODIFIERS: GameModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

export const MAX_PLAYER_NAME = 18;

export const SEAT_CONTROLLERS: readonly SeatController[] = ["human", "ai"];

export const AI_PROFILES: readonly AiProfile[] = ["conservative", "aggressive"];

export const DEFAULT_AI_PROFILE: AiProfile = "conservative";

export const AI_PROFILE_LABELS: Record<AiProfile, string> = {
	conservative: "Conservative",
	aggressive: "Aggressive",
};

export const AI_PROFILE_DESCRIPTIONS: Record<AiProfile, string> = {
	conservative:
		"Keeps a deep credit reserve, buys pair completions and strong value, pays Black Hole fuel only with a buffer, and protects color pairs during liquidation.",
	aggressive:
		"Spends early and often, claims Galaxies and upgrades at low reserves, seizes Hostile Takeovers whenever affordable, and pays Black Hole fuel readily.",
};

export function defaultPlayerSetup(id: number): PlayerSetup {
	const fallback = ((id % 4) + 4) % 4;
	return {
		name: `Commander ${id + 1}`,
		color: SHIP_COLORS[fallback] ?? "sky",
		icon: SHIP_ICONS[fallback] ?? "rocket",
		controller: "human",
		aiProfile: null,
	};
}

export function isSeatController(value: unknown): value is SeatController {
	return value === "human" || value === "ai";
}

export function isAiProfile(value: unknown): value is AiProfile {
	return value === "conservative" || value === "aggressive";
}

/** Normalizes untrusted seat metadata into the canonical human/AI invariant. */
export function normalizeSeatMetadata(
	controller: unknown,
	aiProfile: unknown,
): { controller: SeatController; aiProfile: AiProfile | null } {
	if (controller === "ai") {
		return { controller: "ai", aiProfile: isAiProfile(aiProfile) ? aiProfile : DEFAULT_AI_PROFILE };
	}
	return { controller: "human", aiProfile: null };
}

export function normalizePlayerName(name: string | undefined, fallback: string): string {
	const trimmed = name?.trim().slice(0, MAX_PLAYER_NAME) ?? "";
	return trimmed.length > 0 ? trimmed : fallback;
}

export function isShipColor(value: string): value is ShipColor {
	return (SHIP_COLORS as readonly string[]).includes(value);
}

export function isShipIcon(value: string): value is ShipIcon {
	return (SHIP_ICONS as readonly string[]).includes(value);
}
