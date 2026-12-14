/**
 * Property Inspector state (Milestone 4).
 *
 * A tiny module store so any tile can open the inspector without prop
 * drilling through Board → Tile. Opening is purely a view-layer act: it
 * never touches `GameState`, so the active turn is never disrupted.
 */

let inspectedSpace = $state<number | null>(null);

export const inspector = {
	get space(): number | null {
		return inspectedSpace;
	},
	open(space: number): void {
		inspectedSpace = space;
	},
	close(): void {
		inspectedSpace = null;
	},
};
