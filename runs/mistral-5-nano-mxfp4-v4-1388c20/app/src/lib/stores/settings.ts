import { isRecord, type StorageLike, storageOrNull } from "./storage";

export const SETTINGS_SCHEMA_VERSION = 1 as const;
export const SETTINGS_KEY = "space-monopoly.settings";
export const GRAPHICS_MODES = ["classic-hud", "enhanced-visuals"] as const;
export const AI_SPEEDS = ["normal", "fast"] as const;

export type GraphicsMode = (typeof GRAPHICS_MODES)[number];
export type AiSpeed = (typeof AI_SPEEDS)[number];

export interface GameSettings {
	readonly schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
	readonly muted: boolean;
	readonly graphicsMode?: GraphicsMode;
	readonly aiSpeed: AiSpeed;
}

export interface SettingsInput {
	readonly schemaVersion: typeof SETTINGS_SCHEMA_VERSION;
	readonly muted: boolean;
	readonly graphicsMode?: GraphicsMode;
	readonly aiSpeed?: AiSpeed;
}

export type SettingsStorage = StorageLike;

export type SettingsPatch = Partial<Pick<GameSettings, "muted" | "graphicsMode" | "aiSpeed">>;

const DEFAULT_SETTINGS: GameSettings = {
	schemaVersion: SETTINGS_SCHEMA_VERSION,
	muted: false,
	aiSpeed: "normal",
};

type SettingsRead =
	| { readonly status: "valid"; readonly settings: GameSettings }
	| { readonly status: "unavailable" | "invalid" };

function graphicsMode(value: unknown): GraphicsMode | undefined {
	return GRAPHICS_MODES.find((candidate) => candidate === value);
}

function aiSpeed(value: unknown): AiSpeed {
	return AI_SPEEDS.find((candidate) => candidate === value) ?? "normal";
}

function normalizeSettings(value: Record<string, unknown>): GameSettings {
	const selectedGraphics = graphicsMode(value.graphicsMode);
	return {
		schemaVersion: SETTINGS_SCHEMA_VERSION,
		muted: typeof value.muted === "boolean" ? value.muted : false,
		...(selectedGraphics ? { graphicsMode: selectedGraphics } : {}),
		aiSpeed: aiSpeed(value.aiSpeed),
	};
}

function readSettings(target: SettingsStorage): SettingsRead {
	let raw: string | null;
	try {
		raw = target.getItem(SETTINGS_KEY);
	} catch {
		return { status: "unavailable" };
	}
	if (raw === null) return { status: "valid", settings: DEFAULT_SETTINGS };
	try {
		const parsed: unknown = JSON.parse(raw);
		if (!isRecord(parsed) || parsed.schemaVersion !== SETTINGS_SCHEMA_VERSION) {
			return { status: "invalid" };
		}
		return { status: "valid", settings: normalizeSettings(parsed) };
	} catch {
		return { status: "invalid" };
	}
}

export function loadSettings(storage?: SettingsStorage): GameSettings {
	const target = storageOrNull(storage);
	if (!target) return DEFAULT_SETTINGS;
	const result = readSettings(target);
	return result.status === "valid" ? result.settings : DEFAULT_SETTINGS;
}

export function saveSettings(settings: SettingsInput, storage?: SettingsStorage): boolean {
	const target = storageOrNull(storage);
	if (
		!target ||
		settings.schemaVersion !== SETTINGS_SCHEMA_VERSION ||
		typeof settings.muted !== "boolean"
	) {
		return false;
	}
	if (
		(settings.graphicsMode !== undefined && !graphicsMode(settings.graphicsMode)) ||
		(settings.aiSpeed !== undefined && !AI_SPEEDS.some((speed) => speed === settings.aiSpeed))
	) {
		return false;
	}
	const normalized: GameSettings = {
		schemaVersion: SETTINGS_SCHEMA_VERSION,
		muted: settings.muted,
		...(settings.graphicsMode ? { graphicsMode: settings.graphicsMode } : {}),
		aiSpeed: settings.aiSpeed ?? "normal",
	};
	const raw = JSON.stringify(normalized);
	try {
		target.setItem(SETTINGS_KEY, raw);
		return target.getItem(SETTINGS_KEY) === raw;
	} catch {
		return false;
	}
}

export function updateSettings(patch: SettingsPatch, storage?: SettingsStorage): boolean {
	const target = storageOrNull(storage);
	if (!target) return false;
	const result = readSettings(target);
	if (result.status !== "valid") return false;
	return saveSettings({ ...result.settings, ...patch }, target);
}
