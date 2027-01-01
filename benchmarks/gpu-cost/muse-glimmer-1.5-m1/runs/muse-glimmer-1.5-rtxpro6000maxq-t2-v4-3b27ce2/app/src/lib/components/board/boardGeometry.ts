/**
 * Adaptive perimeter geometry (view layer only).
 *
 * The ring has exactly 7 steps per side, so a rectangular W×H grid can only
 * place the corners at 0/7/14/21 when W = H = 8. Instead tiles are laid out
 * along the perimeter of a rounded rectangle: corners are tiles at the four
 * corners and the six side tiles stretch to fill each edge. Tile width
 * follows the short axis and tile height the long axis, so top/bottom tiles
 * stay tall enough for ribbon + name + 2x2 dock on portrait phones. All
 * coordinates are percentages of the board container.
 */
export interface TileRect {
	/** Left/top/width/height as percentages of the board container. */
	left: number;
	top: number;
	width: number;
	height: number;
}

export type InteriorRect = TileRect;

const SIDE_TILES = 6; // tiles between two corners on each side

function footprint(safeW: number, safeH: number): { tw: number; th: number } {
	const tw = Math.min(safeW, safeH) / 7.2;
	const th = Math.min(Math.max(safeH / 6.4, tw), safeH / 5.2);
	return { tw, th };
}

export function tileRects(width: number, height: number): TileRect[] {
	const safeW = Math.max(width, 1);
	const safeH = Math.max(height, 1);
	const { tw, th } = footprint(safeW, safeH);
	const sideW = (safeW - 2 * tw) / SIDE_TILES;
	const sideH = (safeH - 2 * th) / SIDE_TILES;
	const rects: TileRect[] = [];
	const pct = (v: number, total: number) => (v / total) * 100;

	// Bottom side, clockwise from Earth (bottom-right) to Wormhole Alpha.
	// 7 steps per side => 8 tiles (2 corners + 6 intermediates).
	for (let i = 0; i <= SIDE_TILES + 1; i++) {
		const isCorner = i === 0 || i === SIDE_TILES + 1;
		const w = isCorner ? tw : sideW;
		// Bottom edge runs right-to-left: index 0 at bottom-right, 7 at bottom-left.
		const x = isCorner && i === 0 ? safeW - tw : isCorner ? 0 : safeW - tw - i * sideW;
		rects.push({
			left: pct(x, safeW),
			top: pct(safeH - th, safeH),
			width: pct(w, safeW),
			height: pct(th, safeH),
		});
	}
	// Left side, up from Wormhole Alpha to the Black Hole.
	for (let i = 1; i <= SIDE_TILES + 1; i++) {
		const isCorner = i === SIDE_TILES + 1;
		const h = isCorner ? th : sideH;
		const y = isCorner ? 0 : safeH - th - i * sideH;
		rects.push({ left: 0, top: pct(y, safeH), width: pct(tw, safeW), height: pct(h, safeH) });
	}
	// Top side, left-to-right from the Black Hole to Wormhole Beta.
	for (let i = 1; i <= SIDE_TILES + 1; i++) {
		const isCorner = i === SIDE_TILES + 1;
		const w = isCorner ? tw : sideW;
		const x = isCorner ? safeW - tw : tw + (i - 1) * sideW;
		rects.push({ left: pct(x, safeW), top: 0, width: pct(w, safeW), height: pct(th, safeH) });
	}
	// Right side, down from Wormhole Beta back toward Earth.
	for (let i = 1; i <= SIDE_TILES; i++) {
		rects.push({
			left: pct(safeW - tw, safeW),
			top: pct(th + (i - 1) * sideH, safeH),
			width: pct(tw, safeW),
			height: pct(sideH, safeH),
		});
	}
	return rects;
}

export function interiorRect(width: number, height: number): InteriorRect {
	const safeW = Math.max(width, 1);
	const safeH = Math.max(height, 1);
	const { tw, th } = footprint(safeW, safeH);
	const inset = 3; // safety gap so the deck never touches tile edges
	return {
		left: ((tw + inset) / safeW) * 100,
		top: ((th + inset) / safeH) * 100,
		width: ((safeW - 2 * tw - 2 * inset) / safeW) * 100,
		height: ((safeH - 2 * th - 2 * inset) / safeH) * 100,
	};
}
