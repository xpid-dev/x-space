/**
 * Adaptive perimeter geometry — pure helpers mapping the 28-space ring onto
 * an 8×8 cell grid (reference topology from docs/1-overview.md §2). The
 * *rendered* geometry adapts to the screen: cells stretch to the viewport
 * aspect, so landscape rings are wider-than-tall and portrait boards stack
 * with a docked Command Deck. Ring order is invariant; cell aspect is not.
 */

export const GRID_SIZE = 8;
export const BOARD_GAP = 5;
/** Tighter perimeter gap for phone-width rings (docs/DESIGN-BRIEF.md §8). */
export const PHONE_GAP = 3;
/** Cell base dimension below which tiles switch to compact typography. */
export const COMPACT_BASE = 50;

/** Glyph advance per font-size (em), measured against the bundled faces
 *  including letter-spacing (see Tile.svelte compact overrides). */
const NAME_CHAR_EM_COMPACT = 0.71; // Chakra Petch caps, compact tracking 0
const NAME_CHAR_EM = 0.69; // Chakra Petch caps, 0.04em tracking
const MONO_CHAR_EM_COMPACT = 0.68; // Spline Sans Mono, 0.04em tracking
const MONO_CHAR_EM = 0.72; // Spline Sans Mono, 0.1em tracking

export interface TileType {
	/** Name font size (px). */
	readonly nameFs: number;
	/** Readout/emblem micro font size (px); 0 only when hidden — never on tiles. */
	readonly microFs: number;
	/** Orbital index font size (px). */
	readonly indexFs: number;
	readonly compact: boolean;
	/** Two-word name that fits at a legible size: the whole string locks to
	 *  one line so a tail never strands ("WORMHOLE α") or splits mid-phrase
	 *  ("BLACK / HOLE") (QA-2). */
	readonly nowrap: boolean;
	/** Roomy-but-short cell: reclaimed ribbon/dock chrome so the name stack
	 *  never slices the sector ribbon (QA-2 tablet regression). */
	readonly short: boolean;
	/** Estimated rendered name+readout stack height (px). */
	readonly stackH: number;
	/** Vertical content budget the stack must fit inside (px). */
	readonly budgetH: number;
}

function longestWord(text: string): string {
	return text.split(" ").reduce((a, w) => (w.length > a.length ? w : a), "");
}

/** Chrome metrics mirrored from Tile.svelte CSS, used to fit the vertical
 *  name+readout stack at every geometry (QA-2). Line-height factors are
 *  measured against the bundled faces; dock bands seat the 2×2 ship bay. */
const TILE_BORDER = 2;
const RIBBON_PAD = 3;
const LINE_ROOMY = 1.55;
const LINE_SHORT = 1.15;
const LINE_COMPACT = 1.05;
const BODY_PAD_ROOMY = 2;
const DOCK_COMPACT = 10;
const DOCK_SHORT = 11.5;
const DOCK_ROOMY_PAD = 3;

/**
 * Tile typography for a given cell. Compact (phone-width) tiles guarantee a
 * single legible line for the *whole* name string (aliases keep it short) and
 * a legible readout; roomy tiles keep the wrap-friendly longest-word fit.
 *
 * QA-2 vertical budget: the horizontal fit says nothing about height, so on
 * roomy-but-short cells (tablet stack mode) the horizontal-fit stack can
 * exceed the body and slice the ribbon. Those cells engage the `short`
 * regime — tighter ribbon/dock chrome — and the type is then capped to the
 * remaining budget, with the legibility floors winning over the fit.
 */
export function tileType(
	base: number,
	contentW: number,
	contentH: number,
	name: string,
	readout: string,
): TileType {
	const compact = base < COMPACT_BASE;
	const indexFs = clamp(base * 0.16, 7, 11);
	// 8px horizontal body padding + 2px tile border.
	const avail = Math.max(8, contentW - 10);
	const wholeFit = avail / Math.max(1, name.length) / NAME_CHAR_EM;
	// QA-2: two-word names read worse split mid-phrase ("BLACK / HOLE"); when
	// the whole string fits at a legible size, lock it to a single line.
	const words = name.split(" ");
	const nowrap = !compact && words.length === 2 && wholeFit >= 7.5;
	// Compact tiles guarantee one legible line for the whole name (aliases
	// keep strings short); roomy tiles stay wrap-friendly via longest-word fit.
	const nameFsFit = compact
		? clamp(avail / Math.max(1, name.length) / NAME_CHAR_EM_COMPACT, 7.5, 9)
		: nowrap
			? clamp(wholeFit, 5.5, 15)
			: clamp(
					Math.min(
						base * (longestWord(name).length > 8 ? 0.135 : 0.17),
						avail / Math.max(1, longestWord(name).length) / NAME_CHAR_EM,
					),
					5.5,
					15,
				);
	// Readout is single-line (white-space: nowrap): fit the whole string.
	const microChar = compact ? MONO_CHAR_EM_COMPACT : MONO_CHAR_EM;
	const microFsFit = clamp(
		avail / Math.max(1, readout.length) / microChar,
		compact ? 6.8 : 5.5,
		compact ? 7.8 : 11,
	);

	// Vertical chrome (Tile.svelte mirror): ribbon band, dock band, body pad.
	const emblemFs = compact ? indexFs : indexFs + 2;
	const ribbonH = (short: boolean) =>
		Math.max(indexFs * (compact || short ? 1 : LINE_ROOMY), emblemFs) + RIBBON_PAD;
	const dockH = (short: boolean) =>
		compact ? DOCK_COMPACT : short ? DOCK_SHORT : clamp(base * 0.34, 12, 28) + DOCK_ROOMY_PAD;
	const budgetH = (short: boolean) =>
		Math.max(
			0,
			contentH -
				TILE_BORDER -
				ribbonH(short) -
				dockH(short) -
				(compact || short ? 0 : BODY_PAD_ROOMY),
		);

	// Names wrap at spaces only (max two words → max two lines); estimate the
	// line count from the horizontal fit, then engage `short` when the roomy
	// stack does not fit the roomy budget (QA-2).
	const nameEm = compact ? NAME_CHAR_EM_COMPACT : NAME_CHAR_EM;
	const lines = nowrap ? 1 : name.length * nameFsFit * nameEm > avail ? 2 : 1;
	let short = false;
	if (!compact && lines * nameFsFit + microFsFit * LINE_ROOMY > budgetH(false)) {
		short = true;
	}
	const readoutLH = compact ? LINE_COMPACT : short ? LINE_SHORT : LINE_ROOMY;
	const budget = budgetH(short);
	// Cap the stack into the budget — name first, then readout; the
	// legibility floors always win over the fit.
	const nameFs = Math.min(
		nameFsFit,
		Math.max(compact ? 7.5 : 5.5, (budget - microFsFit * readoutLH) / lines),
	);
	const microFs = Math.min(
		microFsFit,
		Math.max(compact ? 6.8 : 5.5, (budget - lines * nameFs) / readoutLH),
	);
	return {
		nameFs,
		microFs,
		indexFs,
		compact,
		nowrap,
		short,
		stackH: lines * nameFs + microFs * readoutLH,
		budgetH: budget,
	};
}

/**
 * Phone-width display aliases: keep every tile name on one legible line
 * (the full strings are too long for ~45px cells). Roomy tiles use the
 * canonical board name. Wormholes keep their Greek-letter designation.
 */
const COMPACT_NAME_ALIAS: Readonly<Record<string, string>> = {
	"Subspace Transmission": "TX Relay",
	"Cosmic Anomaly": "Anomaly",
	"Orbital Gateway": "Gateway",
};

export function tileDisplayName(
	space: { name: string; kind: string; index: number },
	compact: boolean,
): string {
	if (space.kind === "wormhole") {
		return space.index === 7 ? "WORMHOLE α" : "WORMHOLE β";
	}
	const name = compact ? (COMPACT_NAME_ALIAS[space.name] ?? space.name) : space.name;
	return name.toUpperCase();
}

/** Price/readout row copy; compact variants stay on one legible line.
 *  Owned sectors flip to the live rent indicator (docs/DESIGN-BRIEF.md §4);
 *  mortgaged sectors show the mortgage flag instead. */
export function tileReadout(
	space: {
		kind: string;
		price?: number;
		deck?: string;
		target?: number;
	},
	compact: boolean,
	owned?: { rent: number | null; mortgaged: boolean } | null,
): string {
	switch (space.kind) {
		case "earth":
			// QA-2: diegetic dispatch copy — no legacy "GO" term. Length is
			// pinned by the tablet legibility floor (≤14 chars at microFs ≥7).
			return compact ? "+200 CR" : "DOCK · +200 CR";
		case "property":
		case "galaxy": {
			if (owned?.mortgaged) return compact ? "MORTG" : "MORTGAGED";
			if (owned && owned.rent !== null) {
				return compact ? `${owned.rent} CR` : `${owned.rent} CR RENT`;
			}
			return `${space.price} CR`;
		}
		case "card":
			// QA-4: the readout never repeats the tile name's head-word
			// ("COSMIC ANOMALY / ANOMALY DECK" read as placeholder duplication);
			// both decks share the same draw-intent line instead.
			return compact ? "DRAW CARD" : "DRAW A CARD";
		case "wormhole":
			return `WARP → ${String(space.target).padStart(2, "0")}`;
		case "blackhole":
			return compact ? "SINGULARITY" : "EVENT HORIZON";
	}
	return "";
}

export interface CellPos {
	readonly row: number;
	readonly col: number;
}

/**
 * Ring index → grid cell (0-indexed). Bottom row runs right→left from Earth
 * (0 at bottom-right corner, 7 at bottom-left); left column climbs to 14;
 * top row runs left→right to 21; right column descends 22–27 back to 0.
 */
export function ringToCell(index: number): CellPos {
	const i = ((index % 28) + 28) % 28;
	if (i <= 7) return { row: 7, col: 7 - i };
	if (i <= 14) return { row: 14 - i, col: 0 };
	if (i <= 21) return { row: 0, col: i - 14 };
	return { row: i - 21, col: 7 };
}

export interface BoardMetrics {
	readonly cellW: number;
	readonly cellH: number;
	/** Smaller cell dimension — drives type/ship scale. */
	readonly base: number;
	/** True when cells are taller than wide: tiles rotate their content. */
	readonly vertical: boolean;
	readonly shipSize: number;
	/** Perimeter gap actually used (tighter on phone-width rings). */
	readonly gap: number;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

export function computeMetrics(width: number, height: number): BoardMetrics {
	// Phone-width rings get a tighter gap + smaller dock so cells keep
	// legible type while every tile stays fully labeled (docs/DESIGN-BRIEF.md §8).
	const gap = width < 480 ? PHONE_GAP : BOARD_GAP;
	const cellW = (width - gap * (GRID_SIZE - 1)) / GRID_SIZE;
	const cellH = (height - gap * (GRID_SIZE - 1)) / GRID_SIZE;
	const base = Math.min(cellW, cellH);
	return {
		cellW,
		cellH,
		base,
		vertical: cellH > cellW,
		// Dock bands seat ships in a 2×2 bay: band height ≈ shipSize.
		// Compact cells shrink the dock to buy back vertical type space.
		shipSize: clamp(base * (base < COMPACT_BASE ? 0.3 : 0.34), 12, 28),
		gap,
	};
}

/** Center of a grid cell within a container of the given size. */
export function cellCenter(
	row: number,
	col: number,
	width: number,
	height: number,
): { x: number; y: number } {
	const metrics = computeMetrics(width, height);
	return {
		x: col * (metrics.cellW + BOARD_GAP) + metrics.cellW / 2,
		y: row * (metrics.cellH + BOARD_GAP) + metrics.cellH / 2,
	};
}
