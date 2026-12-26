import { SPACES, spaceAt } from "./board";
import type { GameState, Space } from "./types";

/** The other property in a color pair (same groupId, different index). */
export function pairPartner(space: Extract<Space, { kind: "property" }>): number | undefined {
	return SPACES.find(
		(s) => s.kind === "property" && s.groupId === space.groupId && s.index !== space.index,
	)?.index;
}

/** Unmortgaged Galaxies owned by `playerId`. */
export function galaxyCount(state: GameState, playerId: number): number {
	return SPACES.filter(
		(s) =>
			s.kind === "galaxy" &&
			state.properties[s.index]?.ownerId === playerId &&
			!state.properties[s.index]?.mortgaged,
	).length;
}

/** Prospective base rent if `playerId` owned this space now (pair/galaxy synergy). */
export function prospectiveRent(state: GameState, playerId: number, spaceIndex: number): number {
	const space = spaceAt(spaceIndex);
	if (space.kind === "property") {
		const partnerIndex = pairPartner(space);
		const partnerOwned =
			partnerIndex !== undefined &&
			state.properties[partnerIndex]?.ownerId === playerId &&
			!state.properties[partnerIndex]?.mortgaged;
		return (space.rentTiers[0] ?? 0) * (partnerOwned ? 2 : 1);
	}
	if (space.kind === "galaxy") {
		const nextCount = Math.min(galaxyCount(state, playerId) + 1, 4);
		return space.rentByCount[nextCount] ?? 0;
	}
	return 0;
}
