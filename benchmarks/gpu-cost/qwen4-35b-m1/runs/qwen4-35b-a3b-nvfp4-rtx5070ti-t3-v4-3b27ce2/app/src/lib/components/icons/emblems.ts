/**
 * Emblem selection: maps a board space to its bespoke celestial emblem kind.
 * Pure view-layer helper (no engine mutation) — the engine stays the single
 * source of truth for space data.
 */
import type { Space } from "$lib/engine/types";

export type EmblemKind =
	| "earth"
	| "wormhole"
	| "blackhole"
	| "galaxy"
	| "anomaly"
	| "subspace"
	| "rock"
	| "mars"
	| "asteroid"
	| "gas-giant"
	| "ringed"
	| "ice"
	| "dwarf"
	| "gateway"
	| "moon";

export function emblemForSpace(space: Space): EmblemKind {
	switch (space.kind) {
		case "corner":
			if (space.cornerKind === "earth") return "earth";
			if (space.cornerKind === "wormhole") return "wormhole";
			return "blackhole";
		case "galaxy":
			return "galaxy";
		case "card":
			return space.deck === "anomaly" ? "anomaly" : "subspace";
		case "property":
			switch (space.sector) {
				case "inner-rock":
					return "rock";
				case "red-frontier":
					return "mars";
				case "asteroid-belt":
					return "asteroid";
				case "jovian-system":
					return "gas-giant";
				case "ringed-sector":
					return "ringed";
				case "ice-giants":
					return "ice";
				case "kuiper-edge":
					return "dwarf";
				case "home-orbit":
					return space.index === 27 ? "moon" : "gateway";
			}
	}
}
