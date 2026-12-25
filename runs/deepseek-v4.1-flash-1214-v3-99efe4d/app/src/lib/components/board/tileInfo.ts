import type { Ownership, Space } from "$lib/engine/types";
import { GALAXY_COLOR, GROUP_COLORS } from "./tileColors";

export interface TileInfo {
	accent: string;
	meta: string;
	unit: string | null;
	tag: string;
	icon: "globe" | "orbit" | "sparkles" | "zap" | null;
}

export function tileInfoFor(space: Space): TileInfo {
	if (space.kind === "property") {
		return {
			accent: GROUP_COLORS[space.colorGroup],
			meta: String(space.price),
			unit: "CR",
			tag: "property",
			icon: null,
		};
	}
	if (space.kind === "galaxy") {
		return {
			accent: GALAXY_COLOR,
			meta: String(space.price),
			unit: "CR",
			tag: "galaxy",
			icon: "orbit",
		};
	}
	if (space.kind === "card") {
		if (space.deck === "cosmic-anomaly") {
			return { accent: "#fb7185", meta: "EVENT", unit: null, tag: "anomaly", icon: "zap" };
		}
		return {
			accent: "#67e8f9",
			meta: "COMMS",
			unit: null,
			tag: "transmission",
			icon: "sparkles",
		};
	}
	if (space.corner === "earth") {
		return {
			accent: "#34d399",
			meta: "+200",
			unit: "CR",
			tag: "earth",
			icon: "globe",
		};
	}
	if (space.corner === "black-hole") {
		return { accent: "#fb7185", meta: "TRAP", unit: null, tag: "black-hole", icon: "orbit" };
	}
	return {
		accent: "#c084fc",
		meta: "WARP",
		unit: null,
		tag: space.corner,
		icon: "sparkles",
	};
}

// Soft hyphens render only when narrow, keeping names clean on phones.
const SOFT_HYPHENS: Record<string, string> = {
	Wormhole: "Worm\u00ADhole",
	Subspace: "Sub\u00ADspace",
	Whirlpool: "Whirl\u00ADpool",
	Sombrero: "Som\u00ADbrero",
	Andromeda: "Andro\u00ADmeda",
	Triangulum: "Trian\u00ADgulum",
	Transmission: "Trans\u00ADmission",
};

export function tileLabel(space: Space): string {
	return space.name
		.split(" ")
		.map((word) => SOFT_HYPHENS[word] ?? word)
		.join(" ");
}

export function tileAriaLabel(space: Space, tag: string, owner: Ownership | null): string {
	let base: string;
	if (space.kind === "property") {
		base = `${space.name}, ${tag}, ${space.price} credits`;
	} else if (space.kind === "galaxy") {
		base = `${space.name}, galaxy, ${space.price} credits`;
	} else if (space.kind === "card") {
		base = `${space.name}, ${space.deck} card space`;
	} else {
		base = `${space.name}, corner space`;
	}
	if (!owner) return base;
	const upgrade =
		space.kind === "property" && owner.level > 0
			? `, ${owner.level === 4 ? "Starbase" : `${owner.level} Outpost${owner.level > 1 ? "s" : ""}`}`
			: "";
	return `${base}, owned by Player ${owner.ownerId + 1}${upgrade}${owner.mortgaged ? ", mortgaged" : ""}`;
}
