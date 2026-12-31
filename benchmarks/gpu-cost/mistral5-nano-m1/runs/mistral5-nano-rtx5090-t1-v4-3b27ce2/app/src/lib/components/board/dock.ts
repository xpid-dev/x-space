import type { Player } from "$lib/engine/types";

export interface DockToken {
	player: Player;
	/** Stable fleet-seat slot, independent of which other ships remain. */
	slot: number;
}

export function dockTokens(
	players: readonly Player[],
	position: number,
	visualPositions: Readonly<Record<string, number>>,
): DockToken[] {
	const tokens: DockToken[] = [];
	players.forEach((player, slot) => {
		const currentPosition = visualPositions[player.id] ?? player.position;
		if (currentPosition === position) tokens.push({ player, slot });
	});
	return tokens;
}
