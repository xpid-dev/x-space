import type { AccentId } from "$lib/engine/types";

export const ACCENT_VARS: Record<AccentId, string> = {
	"inner-rock": "var(--sector-inner-rock)",
	"red-frontier": "var(--sector-red-frontier)",
	"asteroid-belt": "var(--sector-asteroid-belt)",
	"jovian-system": "var(--sector-jovian-system)",
	"ringed-sector": "var(--sector-ringed-sector)",
	"ice-giants": "var(--sector-ice-giants)",
	"kuiper-edge": "var(--sector-kuiper-edge)",
	"home-orbit": "var(--sector-home-orbit)",
	earth: "var(--corner-earth)",
	wormhole: "var(--corner-wormhole)",
	"black-hole": "var(--corner-blackhole)",
	galaxy: "var(--space-galaxy)",
	anomaly: "var(--space-anomaly)",
	transmission: "var(--space-subspace)",
};
