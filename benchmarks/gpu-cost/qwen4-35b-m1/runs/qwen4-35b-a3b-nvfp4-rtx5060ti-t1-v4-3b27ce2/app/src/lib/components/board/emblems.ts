/**
 * Bespoke geometric SVG emblem library (24×24 viewBox, stroke-consistent).
 * Keys: corner/special kinds, deck keys, and property names. All line art —
 * no emoji, no raster assets.
 */

import type { Space } from "$lib/engine/types";

export interface EmblemShape {
	/** Stroke path data (may contain multiple subpaths). */
	d: string;
	/** Optional filled accent path (core dots, event horizon). */
	fill?: string;
}

function circle(cx: number, cy: number, r: number): string {
	return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;
}

function dot(cx: number, cy: number, r: number): string {
	return circle(cx, cy, r);
}

const PLANET = circle(12, 12, 6.5);

export const EMBLEMS: Record<string, EmblemShape> = {
	earth: {
		d: `${PLANET} M2 14.6a10 4.1 0 1 0 20 0a10 4.1 0 1 0-20 0`,
		fill: dot(12, 12, 1.6),
	},
	wormhole: {
		d: "M20 12A8 8 0 1 1 12 4 M16 12A4 4 0 1 1 12 8",
		fill: dot(12, 12, 1.5),
	},
	blackhole: {
		d: "M2 13.6a10 4.4 0 1 0 20 0a10 4.4 0 1 0-20 0",
		fill: dot(12, 11.6, 3.4),
	},
	galaxy: {
		d: "M12 3a9 9 0 0 1 9 9 M12 21a9 9 0 0 1-9-9 M12 7.5a4.5 4.5 0 0 1 4.5 4.5 M12 16.5a4.5 4.5 0 0 1-4.5-4.5",
		fill: dot(12, 12, 1.7),
	},
	anomaly: {
		d: "M12 5.5L19 18.5H5Z M12 1.8v2 M4.2 6.2l1.8 1.2 M19.8 6.2l-1.8 1.2",
		fill: dot(12, 14.6, 1.4),
	},
	subspace: {
		d: "M12 20.5V10.5 M8 20.5h8 M8.6 7.6a5 5 0 0 1 6.8 0 M6.2 5a8.6 8.6 0 0 1 11.6 0",
		fill: dot(12, 9, 1.3),
	},
	mercury: { d: `${PLANET}`, fill: `${dot(9.6, 10, 1.1)}${dot(14.2, 13.8, 0.9)}` },
	venus: { d: `${PLANET} M8.6 10.4c2-1.7 4.8-1.7 6.8 0 M8.6 14.2c2 1.7 4.8 1.7 6.8 0` },
	mars: { d: `${PLANET} M7.6 14.2c2.4 1.4 6.4 1.4 8.8 0`, fill: dot(15.4, 8.2, 1) },
	phobos: {
		d: "M8.6 5.8l4.8-1.9 4.9 3.3-1.1 6.4-5.4 3.3-5-2.7z",
		fill: `${dot(11, 9.4, 1)}${dot(14.6, 12.6, 0.8)}`,
	},
	ceres: { d: PLANET, fill: dot(14.4, 9.6, 1.3) },
	vesta: { d: "M7.2 9.2l3.9-3.6 6 1.4 1.6 5-3.4 4.6-6.1-.4z", fill: dot(12.4, 10.6, 1) },
	jupiter: {
		d: `${PLANET} M6.4 9.8h11.2 M5.9 12.6h12.2 M6.4 15.4h11.2`,
		fill: dot(14.6, 14, 0.9),
	},
	europa: { d: `${PLANET} M8.2 7.6c2.9 2.9 4.9 5.4 8.2 8.8 M16.4 8.2c-2.4 2.4-4.8 4.4-7.6 7.6` },
	saturn: { d: `${circle(12, 11.4, 4.9)} M1.8 14.4a10.2 3.4 0 1 0 20.4 0a10.2 3.4 0 1 0-20.4 0` },
	titan: { d: `${PLANET} M4.6 8.4a9.4 9.4 0 0 1 14.8 0` },
	uranus: { d: `${PLANET} M12 1.8a3.8 10.2 0 1 0 0 20.4a3.8 10.2 0 1 0 0-20.4` },
	neptune: { d: `${PLANET} M6.6 10c3-1.6 7.8-1.6 10.8 0 M6.6 14.6c3 1.6 7.8 1.6 10.8 0` },
	pluto: {
		d: `${circle(11, 13, 5.4)} M16.8 4.6a3.2 3.2 0 0 1 4.6 2.2`,
		fill: dot(20.2, 5.4, 1.4),
	},
	eris: { d: `${PLANET} M4.6 19.4l4.2-4.2`, fill: dot(4, 20, 1.1) },
	gateway: {
		d: "M12 4.8l6.2 3.6v7.2L12 19.2l-6.2-3.6V8.4z M12 4.8v2.6 M12 19.2v-2.6",
		fill: dot(12, 12, 1.7),
	},
	"The Moon": {
		d: "M14.8 3.4a9.2 9.2 0 1 0 5.8 14.9 7.4 7.4 0 1 1-5.8-14.9z",
		fill: `${dot(9.6, 9.2, 1)}${dot(8.2, 14.2, 0.8)}`,
	},
};

/** Resolve the emblem key for any board space. */
export function emblemKeyFor(space: Space): string {
	switch (space.kind) {
		case "earth":
			return "earth";
		case "wormhole":
			return "wormhole";
		case "blackhole":
			return "blackhole";
		case "galaxy":
			return "galaxy";
		case "card":
			return space.deck === "anomaly" ? "anomaly" : "subspace";
		case "property":
			return space.name;
	}
}
