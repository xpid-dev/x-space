/**
 * Bespoke inline SVG art (view layer). No emoji, no stock icons — stroke-
 * consistent silhouettes per docs/DESIGN-BRIEF.md §4. All artwork lives in a
 * 24×24 viewBox; `body` paths are livery-filled, `detail` paths are cool-ink
 * strokes drawn on top.
 */
import type { HullClass, Space } from "$lib/engine/types";

export interface ShipArt {
	body: string;
	detail: string;
}

export const SHIP_ART: Record<HullClass, ShipArt> = {
	// Delta-wing interceptor: sleek arrowhead with a notched tail.
	vanguard: {
		body: "M12 1.5 L21.5 21 L12 16.8 L2.5 21 Z",
		detail: "M12 5.5 L15.2 14.6 L8.8 14.6 Z M8.6 18.6 L10.2 16.2 M15.4 18.6 L13.8 16.2",
	},
	// Dish-array deep-space probe: lens dish over a bus with mast.
	cassini: {
		body: "M4.8 8.2 Q12 2.6 19.2 8.2 Q12 12.8 4.8 8.2 Z M9.9 14.6 h4.2 v5.6 h-4.2 Z",
		detail: "M12 10.9 L12 14.6 M8 8.4 Q12 5.6 16 8.4 M9.9 16.6 h4.2 M9.9 18.4 h4.2",
	},
	// Twin-nacelle solar clipper: two pods, spine, nose cone.
	helios: {
		body: "M12 2.4 L14.4 7 L9.6 7 Z M5.4 6.4 h3.4 v12.4 h-3.4 Z M15.2 6.4 h3.4 v12.4 h-3.4 Z M8.8 10.6 h6.4 v3.2 h-6.4 Z",
		detail:
			"M5.4 9.6 h3.4 M5.4 12.6 h3.4 M5.4 15.6 h3.4 M15.2 9.6 h3.4 M15.2 12.6 h3.4 M15.2 15.6 h3.4 M10.2 12.2 h3.6",
	},
	// Armored hexagonal cruiser: double hex with bow spine.
	aegis: {
		body: "M12 1.8 L20.8 6.9 L20.8 17.1 L12 22.2 L3.2 17.1 L3.2 6.9 Z",
		detail: "M12 6 L17 8.9 L17 15.1 L12 18 L7 15.1 L7 8.9 Z M12 1.8 L12 6",
	},
};

/** Player liveries in fleet order (CSS tokens from app.css). */
export const PLAYER_LIVERIES: readonly string[] = [
	"var(--signal-ion)",
	"var(--signal-mint)",
	"var(--signal-amber)",
	"var(--signal-violet)",
];

export type EmblemKind =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "galaxy"
	| "anomaly"
	| "subspace"
	| "planet"
	| "moon";

export interface EmblemArt {
	strokes: readonly string[];
	fills?: readonly string[];
}

export const EMBLEMS: Record<EmblemKind, EmblemArt> = {
	// Ringed orb with a surface meridian.
	earth: {
		strokes: [
			"M12 6.5 A5.5 5.5 0 1 1 11.99 6.5 Z",
			"M2.6 15 C7 18.2 17 12.2 21.4 9",
			"M9 7.6 Q11.6 12 9 16.4",
		],
	},
	// Linked vortex: counter-swirling arms around a core.
	wormhole: {
		strokes: [
			"M12 10.5 A1.5 1.5 0 1 1 10.5 12 A1.5 1.5 0 1 1 12 10.5 Z",
			"M12 4.5 A7.5 7.5 0 0 1 19.5 12",
			"M12 7 A5 5 0 0 0 7 12",
			"M12 19.5 A7.5 7.5 0 0 1 4.5 12",
			"M12 17 A5 5 0 0 0 17 12",
		],
	},
	// Accretion disk around a dark core.
	blackhole: {
		strokes: ["M2.5 12 A9.5 3.8 0 1 0 21.5 12 A9.5 3.8 0 1 0 2.5 12 Z", "M5 8.2 Q12 3.8 19 8.2"],
		fills: ["M12 9 A3 3 0 1 1 8.99 9 A3 3 0 1 1 12 9 Z"],
	},
	// Two-arm spiral galaxy.
	galaxy: {
		strokes: [
			"M12 10.8 A1.2 1.2 0 1 1 10.8 12 A1.2 1.2 0 1 1 12 10.8 Z",
			"M12 10.8 C15.5 8 19.5 9.5 20 13",
			"M12 13.2 C8.5 16 4.5 14.5 4 11",
			"M18.6 8.6 Q20.8 10.8 20.4 13.6",
			"M5.4 15.4 Q3.2 13.2 3.6 10.4",
		],
	},
	// Flare prism: refracting triangle with emission rays.
	anomaly: {
		strokes: [
			"M12 4.5 L20 19 L4 19 Z",
			"M12 9.5 L16.4 17 L7.6 17 Z",
			"M12 4.5 L12 2",
			"M20 19 L22 20.6",
			"M4 19 L2 20.6",
		],
	},
	// Signal dish receiving telemetry waves.
	subspace: {
		strokes: [
			"M4.5 14.5 Q9 4.5 19.5 9",
			"M9 10.8 L9 19.5",
			"M5.5 19.5 h7",
			"M14.5 5.5 A6 6 0 0 1 18.8 10",
			"M13.5 2.6 A9.6 9.6 0 0 1 21.2 10.4",
		],
	},
	// Banded gas giant.
	planet: {
		strokes: [
			"M12 5.5 A6.5 6.5 0 1 1 11.99 5.5 Z",
			"M6.6 10 Q12 12.2 17.4 10",
			"M6.6 14 Q12 16.2 17.4 14",
		],
	},
	// Cratered crescent — The Moon.
	moon: {
		strokes: ["M14.6 3.4 A9 9 0 1 0 20.6 13.8 A7.2 7.2 0 1 1 14.6 3.4 Z"],
		fills: [
			"M8.4 8.6 m-1.1 0 a1.1 1.1 0 1 1 2.2 0 a1.1 1.1 0 1 1 -2.2 0 Z",
			"M7 13.4 m-0.8 0 a0.8 0.8 0 1 1 1.6 0 a0.8 0.8 0 1 1 -1.6 0 Z",
		],
	},
};

export function emblemKindFor(space: Space): EmblemKind {
	switch (space.kind) {
		case "earth":
			return "earth";
		case "wormhole":
			return "wormhole";
		case "blackhole":
			return "blackhole";
		case "galaxy":
			return "galaxy";
		case "anomaly":
			return "anomaly";
		case "subspace":
			return "subspace";
		case "property":
			return space.boardwalk ? "moon" : "planet";
	}
}

/** Ribbon color token for a space (sector identity per DESIGN-BRIEF §2). */
export function ribbonVar(space: Space): string {
	switch (space.kind) {
		case "earth":
			return "var(--corner-earth)";
		case "wormhole":
			return "var(--corner-wormhole)";
		case "blackhole":
			return "var(--corner-blackhole)";
		case "galaxy":
			return "var(--space-galaxy)";
		case "anomaly":
			return "var(--space-anomaly)";
		case "subspace":
			return "var(--space-subspace)";
		case "property":
			return `var(--sector-${space.group})`;
	}
}
