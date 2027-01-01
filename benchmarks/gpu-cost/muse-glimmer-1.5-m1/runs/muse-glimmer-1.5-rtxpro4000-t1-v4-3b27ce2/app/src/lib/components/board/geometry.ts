/**
 * View-only ring -> 8x8 perimeter mapping. Corners stay canonical:
 * 0 bottom-right, 7 bottom-left, 14 top-left, 21 top-right.
 * The interior (cols/rows 2..7) is reserved for the Command Deck.
 */
export function cellForIndex(index: number): { col: number; row: number } {
	if (index <= 7) return { col: 8 - index, row: 8 }; // bottom edge, right -> left
	if (index <= 14) return { col: 1, row: 15 - index }; // left edge, bottom -> top
	if (index <= 21) return { col: index - 13, row: 1 }; // top edge, left -> right
	return { col: 8, row: index - 20 }; // right edge, top -> bottom
}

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
