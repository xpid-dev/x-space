/**
 * Adaptive perimeter geometry — the view-layer map from ring index to pixel
 * rect. The engine ring (0–27, corners 0/7/14/21) is invariant; the rendered
 * frame adapts to the container aspect (docs/1-overview.md §2, DESIGN-BRIEF
 * §8): a square 8×8 reference, a wide landscape frame, or a tall portrait
 * frame. Corners stay put: Earth BR, Wormhole Alpha BL, Black Hole TL,
 * Wormhole Beta TR; direction of play is clockwise.
 *
 * Frame anatomy (four edges + four corner plates):
 *  - bottom edge: indices 0–7   (rendered left→right as 7,6,…,1,0)
 *  - left edge:   indices 8–13  (rendered top→bottom as 13,…,8)
 *  - top edge:    indices 14–21 (rendered left→right as 14,…,21)
 *  - right edge:  indices 22–27 (rendered top→bottom as 22,…,27)
 */

export type BoardMode = "square" | "landscape" | "portrait";

export interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

export interface TileRect extends Rect {
	index: number;
	/** True when the tile is markedly wider than tall (horizontal anatomy). */
	wide: boolean;
	/** True when the tile is markedly taller than wide (vertical anatomy). */
	tall: boolean;
}

export interface BoardGeometry {
	mode: BoardMode;
	width: number;
	height: number;
	/** Corner plate size. */
	cornerW: number;
	cornerH: number;
	/** Pixel rect per ring index, in clockwise ring order. */
	tiles: TileRect[];
	/** Reserved center void for the Command Deck. */
	voidRect: Rect;
}

/** Fraction of the container the frame may use (small breathing margin). */
const FILL = 0.97;

export function geometryModeFor(aspect: number): BoardMode {
	if (aspect >= 1.15) return "landscape";
	if (aspect <= 0.9) return "portrait";
	return "square";
}

function makeTiles(
	cw: number,
	ch: number,
	tw: number,
	sh: number,
	W: number,
	H: number,
): TileRect[] {
	const tiles: TileRect[] = [];
	const put = (index: number, x: number, y: number, w: number, h: number): void => {
		tiles[index] = { index, x, y, w, h, wide: w > h * 1.4, tall: h > w * 1.4 };
	};
	// Bottom edge (y = H − ch): index 7 at x=0 … index 0 at x = W − cw.
	for (let i = 1; i <= 6; i += 1) put(i, cw + (i - 1) * tw, H - ch, tw, ch);
	put(0, W - cw, H - ch, cw, ch);
	put(7, 0, H - ch, cw, ch);
	// Left edge (x = 0): index 13 topmost interior … index 8 bottommost.
	for (let i = 8; i <= 13; i += 1) put(i, 0, ch + (13 - i) * sh, cw, sh);
	// Top edge (y = 0): index 14 at x=0 … index 21 at x = W − cw.
	put(14, 0, 0, cw, ch);
	for (let i = 15; i <= 20; i += 1) put(i, cw + (i - 15) * tw, 0, tw, ch);
	put(21, W - cw, 0, cw, ch);
	// Right edge (x = W − cw): index 22 topmost … index 27 bottommost.
	for (let i = 22; i <= 27; i += 1) put(i, W - cw, ch + (i - 22) * sh, cw, sh);
	return tiles;
}

/**
 * Compute the full board geometry for a container of areaW × areaH px.
 * Pure function — unit-tested in geometry.test.ts.
 */
export function computeGeometry(areaW: number, areaH: number): BoardGeometry {
	const safeW = Math.max(1, areaW);
	const safeH = Math.max(1, areaH);
	const aspect = safeW / safeH;
	const mode = geometryModeFor(aspect);

	let W: number;
	let H: number;
	let cw: number;
	let ch: number;
	let tw: number;
	let sh: number;

	if (mode === "landscape") {
		// Eight tile-heights tall; width stretches with wide bottom/top plates.
		H = safeH * FILL;
		W = Math.min(safeW * FILL, H * 2.1);
		const u = H / 8;
		ch = u;
		sh = u;
		cw = u * 1.35;
		tw = (W - 2 * cw) / 6;
	} else if (mode === "portrait") {
		// Eight tile-widths wide; height stretches with tall side plates.
		W = safeW * FILL;
		H = Math.min(safeH * FILL, W * 1.9);
		const u = W / 8;
		cw = u;
		ch = u;
		tw = u;
		sh = (H - 2 * ch) / 6;
	} else {
		// Square 8×8 reference topology.
		const u = (Math.min(safeW, safeH) * FILL) / 8;
		W = u * 8;
		H = u * 8;
		cw = u;
		ch = u;
		tw = u;
		sh = u;
	}

	return {
		mode,
		width: W,
		height: H,
		cornerW: cw,
		cornerH: ch,
		tiles: makeTiles(cw, ch, tw, sh, W, H),
		voidRect: { x: cw, y: ch, w: W - 2 * cw, h: H - 2 * ch },
	};
}

export interface BaySlot {
	cx: number;
	cy: number;
	size: number;
}

/**
 * 2×2 docking-bay slot centers for a tile (fractional layout per anatomy):
 * the bay anchors to the tile's lower half so sector copy always sits above
 * the docking zone; wide tiles dock lower-right. All four ships can share one
 * tile without overlapping.
 */
export function baySlot(tile: TileRect, slot: number): BaySlot {
	let bx: number;
	let by: number;
	let bw: number;
	let bh: number;
	if (tile.wide) {
		bx = tile.x + tile.w * 0.62;
		by = tile.y + tile.h * 0.48;
		bw = tile.w * 0.34;
		bh = tile.h * 0.46;
	} else if (tile.tall) {
		bx = tile.x + tile.w * 0.22;
		by = tile.y + tile.h * 0.56;
		bw = tile.w * 0.56;
		bh = tile.h * 0.38;
	} else {
		bx = tile.x + tile.w * 0.2;
		by = tile.y + tile.h * 0.58;
		bw = tile.w * 0.6;
		bh = tile.h * 0.36;
	}
	const col = slot % 2;
	const row = Math.floor(slot / 2);
	const size = Math.min(bw, bh) / 2;
	return {
		cx: bx + (col + 0.5) * (bw / 2),
		cy: by + (row + 0.5) * (bh / 2),
		size,
	};
}
