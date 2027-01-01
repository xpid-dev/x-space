import type { HullId } from "$lib/engine/types.js";

export const HULL_COLORS: Record<HullId, string> = {
	vanguard: "#4be1ff",
	cassini: "#4fe3a5",
	helios: "#ffb84d",
	aegis: "#ff8fa3",
};

export const HULL_LABELS: Record<HullId, string> = {
	vanguard: "Vanguard",
	cassini: "Cassini",
	helios: "Helios",
	aegis: "Aegis",
};

export const SECTOR_COLORS: Record<string, string> = {
	"inner-rock": "var(--sector-inner-rock)",
	"red-frontier": "var(--sector-red-frontier)",
	"asteroid-belt": "var(--sector-asteroid-belt)",
	"jovian-system": "var(--sector-jovian-system)",
	"ringed-sector": "var(--sector-ringed-sector)",
	"ice-giants": "var(--sector-ice-giants)",
	"kuiper-edge": "var(--sector-kuiper-edge)",
	"home-orbit": "var(--sector-home-orbit)",
};
