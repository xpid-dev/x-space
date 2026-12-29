/** 8x8 perimeter topology: index 0 at bottom-right, clockwise. */
export interface Cell {
	col: number; // 1-based
	row: number; // 1-based
}

export function cellForIndex(index: number): Cell {
	if (index >= 0 && index <= 7) return { col: 8 - index, row: 8 };
	if (index >= 8 && index <= 14) return { col: 1, row: 15 - index };
	if (index >= 15 && index <= 21) return { col: index - 13, row: 1 };
	return { col: 8, row: index - 20 };
}

// Slot CENTRES as fractions of the cell (2x2 sub-grid, x 0.25/0.75 so the
// tile's centre tap point clears every token by at least 3px on the
// narrowest (~44px) mobile cell, y 0.50/0.83 keeping the name band clear
// and same-column tokens non-overlapping: the 0.33 row gap exceeds the
// worst-case token height fraction). Centres — not top-left corners — so
// the token is rendered with translate(-50%, -50%). With tokens sized
// clamp(16px, 3.2vmin, 28px) the half-token is ~0.18 of a narrow cell's
// width, so the whole token box stays inside the cell at every viewport.
// Tokens are also pointer-events-none (explicitly, on the token itself)
// so a ship sitting on a tile never intercepts its Inspect tap.
const SLOT_OFFSETS: { x: number; y: number }[] = [
	{ x: 0.25, y: 0.5 },
	{ x: 0.75, y: 0.5 },
	{ x: 0.25, y: 0.83 },
	{ x: 0.75, y: 0.83 },
];

export interface OverlaySize {
	width: number;
	height: number;
	gapX: number;
	gapY: number;
}

/**
 * Token centre in % of the overlay, computed from the overlay's real cell
 * and gap geometry. A gapless 8-cell model drifts by up to 7 gaps on the
 * last row/column, pushing lower slots past the tile edge on short boards;
 * the overlay's inset must match the board's padding (inset-1 / sm:inset-2)
 * so the overlay spans exactly the grid content area.
 */
export function tokenPercent(
	index: number,
	slot: number,
	overlay: OverlaySize,
): { left: number; top: number } {
	const { col, row } = cellForIndex(index);
	const offset = SLOT_OFFSETS[slot % SLOT_OFFSETS.length];
	const cellW = (overlay.width - 7 * overlay.gapX) / 8;
	const cellH = (overlay.height - 7 * overlay.gapY) / 8;
	return {
		left: (((col - 1) * (cellW + overlay.gapX) + offset.x * cellW) / overlay.width) * 100,
		top: (((row - 1) * (cellH + overlay.gapY) + offset.y * cellH) / overlay.height) * 100,
	};
}

/**
 * Concise labels for narrow (<sm) tiles, where a full name's longest word
 * cannot fit the ~42px cell width at a legible size. Full name remains
 * available via the tile's `title`. Names not listed render in full and
 * wrap only at word boundaries.
 */
export const SHORT_NAMES: Record<string, string> = {
	"Subspace Transmission": "Subspace",
};

/** Single-word names too long for 8px in a narrow cell; render at 7.5px. */
export const NARROW_LONG_NAMES: ReadonlySet<string> = new Set(["Andromeda", "Triangulum"]);

export const GROUP_COLORS: Record<string, string> = {
	"Inner Rock": "#94a3b8",
	"Red Frontier": "#ef4444",
	"Asteroid Belt": "#a78bfa",
	"Jovian System": "#f97316",
	"Ringed Sector": "#facc15",
	"Ice Giants": "#22d3ee",
	"Kuiper Edge": "#e879f9",
	"Home Orbit": "#4ade80",
};
