import type { AiProfile, ControllerType, PlayerId, ShipIcon, SpeedModifiers } from "./types";

export const CONTROLLER_TYPES: readonly ControllerType[] = ["human", "ai"];

export const AI_PROFILE_IDS: readonly AiProfile[] = ["conservative", "aggressive"];

export const DEFAULT_AI_PROFILE: AiProfile = "conservative";

export interface PlayerConfig {
	name: string;
	color: string;
	icon: ShipIcon;
	/** Omitted means human. AI seats without a profile default to conservative. */
	controller?: ControllerType;
	aiProfile?: AiProfile;
}

export const PLAYER_COLORS: readonly string[] = [
	"#22d3ee",
	"#f472b6",
	"#fbbf24",
	"#a3e635",
	"#a78bfa",
	"#fb923c",
	"#38bdf8",
	"#f87171",
];

export const SHIP_ICONS: readonly ShipIcon[] = [
	"rocket",
	"satellite",
	"orbit",
	"star",
	"radar",
	"compass",
];

export const DEFAULT_PLAYERS: readonly PlayerConfig[] = [
	{ name: "Player 1", color: "#22d3ee", icon: "rocket", controller: "human" },
	{ name: "Player 2", color: "#f472b6", icon: "satellite" },
	{ name: "Player 3", color: "#fbbf24", icon: "orbit" },
	{ name: "Player 4", color: "#a3e635", icon: "star" },
];

export const DEFAULT_MODIFIERS: SpeedModifiers = {
	quickStart: false,
	turnLimit: false,
	hostileTakeover: false,
};

/**
 * Validate setup configs: exactly `count` entries, non-empty trimmed names,
 * unique names/colors/icons, known color/icon pools. Throws on any violation.
 */
export function validatePlayerConfigs(
	configs: readonly PlayerConfig[],
	count: number,
): PlayerConfig[] {
	if (configs.length !== count) {
		throw new Error(`Expected ${count} player configs, got ${configs.length}`);
	}
	const seenNames = new Set<string>();
	const seenColors = new Set<string>();
	const seenIcons = new Set<ShipIcon>();
	return configs.map((cfg) => {
		const name = cfg.name.trim();
		if (!name) throw new Error("Player names must not be empty");
		if (seenNames.has(name.toLowerCase())) throw new Error(`Duplicate player name: ${name}`);
		if (!PLAYER_COLORS.includes(cfg.color)) throw new Error(`Unknown ship color: ${cfg.color}`);
		if (seenColors.has(cfg.color)) throw new Error(`Duplicate ship color: ${cfg.color}`);
		if (!SHIP_ICONS.includes(cfg.icon)) throw new Error(`Unknown ship icon: ${cfg.icon}`);
		if (seenIcons.has(cfg.icon)) throw new Error(`Duplicate ship icon: ${cfg.icon}`);
		const controller = cfg.controller ?? "human";
		if (!CONTROLLER_TYPES.includes(controller)) {
			throw new Error(`Unknown controller type: ${String(cfg.controller)}`);
		}
		let aiProfile: AiProfile | undefined;
		if (controller === "ai") {
			aiProfile = cfg.aiProfile ?? DEFAULT_AI_PROFILE;
			if (!AI_PROFILE_IDS.includes(aiProfile)) {
				throw new Error(`Unknown AI profile: ${String(cfg.aiProfile)}`);
			}
		} else if (cfg.aiProfile !== undefined) {
			// A human seat carrying a profile is a caller bug; reject it
			// rather than silently keeping a misleading field.
			if (!AI_PROFILE_IDS.includes(cfg.aiProfile)) {
				throw new Error(`Unknown AI profile: ${String(cfg.aiProfile)}`);
			}
			aiProfile = undefined;
		}
		seenNames.add(name.toLowerCase());
		seenColors.add(cfg.color);
		seenIcons.add(cfg.icon);
		return aiProfile === undefined
			? { name, color: cfg.color, icon: cfg.icon, controller }
			: { name, color: cfg.color, icon: cfg.icon, controller, aiProfile };
	});
}

export function playerIdForIndex(index: number): PlayerId {
	return index as PlayerId;
}
