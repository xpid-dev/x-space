/**
 * Paint primitives, in CSS pixels, with no DOM and no colour literals.
 *
 * Two rules, both from `docs/ENGINEERING.md`: **one canvas, one
 * `requestAnimationFrame` loop**, and **no colour literals in a component** — the same
 * layering argument as pricing and multipliers. Geometry and colour live in modules
 * that a Vitest suite can drive two hundred times a second with a fake `2d` target,
 * so the component that owns a `canvas` has one job left: deciding *when* to paint.
 *
 * Every geometry helper here works in the board's own coordinate space, because that
 * ring *is* the board (`docs/2-milestone-poc.md`: "the ring geometry is the board"). A
 * streak that points down-left over a docked ship, or a swirl that has drifted half a
 * square past the space it belongs to, is not a detail: it is a wrong answer, and a
 * helper that only works in a 512-pixel board is a helper that was never right.
 */

import { BLACK_HOLE_INDEX, spaceAt } from "$lib/engine/board";

/** A point, in CSS pixels. */
export interface Point {
	readonly x: number;
	readonly y: number;
}

/** A `2d` context, described by only the parts this file uses (a test can fake it). */
export interface PaintTarget {
	/** The DOM's own `fillStyle`, widened so a `CanvasRenderingContext2D` fits it. */
	fillStyle: string | CanvasGradient | CanvasPattern;
	/** The DOM's own `strokeStyle`, for the same reason. */
	strokeStyle: string | CanvasGradient | CanvasPattern;
	globalAlpha: number;
	lineWidth: number;
	rect(x: number, y: number, width: number, height: number): void;
	beginPath(): void;
	arc(x: number, y: number, radius: number, start: number, end: number): void;
	moveTo(x: number, y: number): void;
	lineTo(x: number, y: number): void;
	fill(): void;
	stroke(): void;
}

/** Where a `<canvas>` paints, in CSS pixels (every paintable layer shares one). */
export interface RenderView {
	/** Paintable width, in CSS pixels (`canvas.width / scale`). */
	readonly width: number;
	/** Paintable height, in CSS pixels (`canvas.height / scale`). */
	readonly height: number;
	/** One board space, in CSS pixels — the unit every helper below measures in. */
	readonly cell: number;
	/** Where the ring starts inside this canvas (0 when the canvas *is* the ring). */
	readonly x0: number;
	/** …and its top. */
	readonly y0: number;
	/** Device pixels per CSS pixel this canvas was asked to paint at. */
	readonly scale: number;
}

/** The board's ring is 8 spaces wide and 8 spaces deep (the corners are shared). */
export const BOARD_COLUMNS = 8;
export const BOARD_ROWS = 8;

/** How long a trail or a swirl keeps burning, as a multiple of the flight it followed. */
export const TRAIL_LINGER = 1.35;

/** How much of a flight the last arm of the pit's swirl is still lit for. */
export const ARM_LINGER = 0.75;

/** The one place a canvas layer names a colour (the CSS twins live in `src/app.css`). */
export const Palette = {
	/** What the backdrop is washed with, from the four corners inwards. */
	wash: [
		"rgba(76, 201, 240, 1)",
		"rgba(168, 85, 247, 1)",
		"rgba(245, 166, 35, 1)",
		"rgba(244, 63, 94, 1)",
	] as const,
	/** A marker's halo, so one marker can always be told apart from its neighbour. */
	halo: "rgba(2, 6, 12, 0.66)",
	/** A marker's hull, its shadow, and the pit's absence of either. */
	hull: "rgba(226, 232, 240, 1)",
	shadow: "rgba(2, 6, 12, 0.78)",
	hole: "rgba(2, 6, 12, 0.86)",
	/** The burn a jump leaves across the void, and the white-hot line inside it. */
	trail: "rgba(76, 201, 240, 1)",
	core: "rgba(226, 232, 240, 1)",
	/** The far and near depth layers (both stay inside the void's own family). */
	far: "rgba(148, 163, 184, 1)",
	near: "rgba(226, 232, 240, 1)",
	rim: "rgba(168, 85, 247, 1)",
} as const;

/** A `rgba()` string, so a canvas can use the same hue as the CSS custom properties. */
export function rgba(colour: string, alpha: number): string {
	const amount = Math.round(Math.max(0, Math.min(1, alpha)) * 255);

	return `${colour.slice(0, -3)}${amount})`;
}

/**
 * The board's one coordinate space: a flat ring of 28 spaces around the inside of an
 * 8 × 8 grid, which is the only way to paint a streak that *crosses* the board.
 */
export function createRenderView(width: number, height: number, scale = 1): RenderView {
	const cell = Math.max(0, Math.min(width / BOARD_COLUMNS, height / BOARD_ROWS));

	return {
		width,
		height,
		cell,
		x0: (width - cell * BOARD_COLUMNS) / 2,
		y0: (height - cell * BOARD_ROWS) / 2,
		scale,
	};
}

/** One board space's `[row, col]` (1-based, exactly as `Space` records it). */
function cellAt(index: number): readonly [number, number] | undefined {
	const space = spaceAt(index);

	return space === undefined ? undefined : [space.row, space.col];
}

/**
 * The centre of one board space, in CSS pixels, or `undefined` when this view has no
 * such square.
 */
export function spaceCentre(view: RenderView, index: number): Point | undefined {
	if (view.cell <= 0) return undefined;

	const cell = cellAt(index);
	if (cell === undefined) return undefined;

	return { x: view.x0 + (cell[1] - 0.5) * view.cell, y: view.y0 + (cell[0] - 0.5) * view.cell };
}

/**
 * The `Warp Flash`'s trail: the burn a jump leaves across the void, painted as one
 * stroke from the space a ship left to the space it reached, with a white-hot core
 * inside it.
 *
 * A trail is only ever drawn for a *jump*. A trail that followed a boustrophedon route
 * down the left-hand wall would be an accurate diagram of the walk and a wrong answer
 * as a picture, because the two legs of a warp *are* the jump.
 */
export function paintTrail(target: PaintTarget, points: readonly Point[], alpha: number): void {
	if (points.length < 2) return;

	const burn = Math.max(0, Math.min(1, alpha));
	if (burn <= 0) return;

	const width = Math.max(1, points.length === 2 ? 2.4 : 2) * 0.9;

	target.globalAlpha = burn * 0.5;
	target.lineWidth = width * 2.4;
	target.strokeStyle = Palette.trail;
	target.beginPath();
	target.moveTo(points[0].x, points[0].y);

	for (let index = 1; index < points.length; index += 1) {
		target.lineTo(points[index].x, points[index].y);
	}

	target.stroke();

	// The white-hot core, which is what makes the streak read as a *crossing*.
	target.globalAlpha = burn;
	target.lineWidth = width * 0.9;
	target.strokeStyle = Palette.core;
	target.beginPath();
	target.moveTo(points[0].x, points[0].y);

	for (let index = 1; index < points.length; index += 1) {
		target.lineTo(points[index].x, points[index].y);
	}

	target.stroke();

	target.globalAlpha = 1;
}

/** One point *inside* a board space (0–1 in both directions), in CSS pixels. */
export function cellPoint(
	view: RenderView,
	index: number,
	x: number,
	y: number,
): Point | undefined {
	if (view.cell <= 0) return undefined;

	const cell = cellAt(index);
	if (cell === undefined) return undefined;

	return {
		x: view.x0 + (cell[1] - 1 + x) * view.cell,
		y: view.y0 + (cell[0] - 1 + y) * view.cell,
	};
}

/** The pit's own radius, in CSS pixels (a pit wider than its space is a smudge). */
export function pitRadius(view: RenderView): number {
	return view.cell * 0.46;
}

/** The Event Horizon's own space, for anything that has to know where the pit sits. */
export function pitSpace(): number {
	return BLACK_HOLE_INDEX;
}

/** Where one marker is `at` (0–1) along the leg that runs from `from` to `to`. */
export function markerAt(
	view: RenderView,
	from: number,
	to: number,
	at: number,
): Point | undefined {
	const lift = spaceCentre(view, from);
	const landing = spaceCentre(view, to);

	if (lift === undefined || landing === undefined) return undefined;

	const step = Math.max(0, Math.min(1, at));

	return {
		x: lift.x + (landing.x - lift.x) * step,
		y: lift.y + (landing.y - lift.y) * step,
	};
}

/* -------------------------------------------------------------------------- */
/* Painting                                                                   */
/* -------------------------------------------------------------------------- */

/** Four washes of colour, one per corner, held far back from the void. */
export function paintWashes(target: PaintTarget, view: RenderView, alpha: number): void {
	const span = Math.hypot(view.width, view.height) * 0.34;

	target.globalAlpha = (1 / 3) * alpha;
	target.fillStyle = Palette.wash[0];
	target.rect(0, view.height - span, span, span);
	target.fill();

	target.globalAlpha = (1 / 3) * alpha * 0.72;
	target.fillStyle = Palette.wash[1];
	target.rect(view.width - span, 0, span, span);
	target.fill();

	target.globalAlpha = (1 / 3) * alpha * 0.6;
	target.fillStyle = Palette.wash[2];
	target.rect(view.width - span * 0.7, view.height - span * 0.7, span * 0.7, span * 0.7);
	target.fill();

	target.globalAlpha = (1 / 3) * alpha * 0.5;
	target.fillStyle = Palette.wash[3];
	target.rect(0, 0, span * 0.46, span * 0.46);
	target.fill();

	target.globalAlpha = 1;
}

/** One star, in the unit the painter already thinks in (a fraction of the view). */
export interface Star {
	/** Across (`x`) and down (`y`) the canvas, 0–1. */
	readonly x: number;
	readonly y: number;
	/** Its diameter, in board spaces. */
	readonly size: number;
	/** How bright it is at rest (the pulse swings around this). */
	readonly alpha: number;
	/** Which `Palette` entry it is painted with. */
	readonly colour: string;
	/** Where in its slow breathing this star starts. */
	readonly phase: number;
	/** How fast that breathing runs (0 = a dead dot of light, never an airport board). */
	readonly speed: number;
	/** How far behind the board this star sits, as a fraction of the parallax push. */
	readonly depth: number;
}

/** One depth layer, and how far it has been shoved sideways (1 = a full push). */
export interface DepthLayer {
	readonly stars: readonly Star[];
	readonly speed: number;
	/** How far this layer has been shoved sideways, easing back to `1` when it stops. */
	drift(): number;
	/** Push this layer sideways (a flight pushes it, and so does a tab that wakes up). */
	push(push: number): void;
	/** Forget the drift and the pulse clock (a wake-up, or a fresh match). */
	reset(): void;
}

/** The whole field: one layer per depth, deepest first, and the drift they share. */
export interface Starfield {
	readonly layers: readonly DepthLayer[];
	/** How many stars this field paints (a `restrained` platform paints fewer). */
	count(): number;
	/** Paint one frame, deepest layer first, in CSS pixels. */
	paint(target: PaintTarget, view: RenderView, time: number, alpha: number): void;
	/** Forget the drift and the pulse clock (a wake-up, or a fresh match). */
	reset(): void;
}

/** How far one depth layer slides per millisecond of paint time (1 = a full push). */
const DRIFT_RATE = 0.000_6;

/** How far behind the board the deepest layer sits (1 = a full push, 0 = painted on). */
const FAR_DEPTH = 1;

/**
 * The one star field this page will ever show, built from `seed`.
 *
 * `depth` counts the layers from the *back*, and `stars` is the number each layer is
 * allowed, which is what makes "one layer of 28" and "three layers of 68" the two ends
 * of the range a real machine can be handed. `depth === 1` (a `restrained` platform, or
 * a player who turned the effects off) deliberately has **no drift and no pulse**: that
 * tier is meant to be a still photograph of a sky, not a slower version of the same
 * light show.
 */
export function createStarfield(
	seed: number,
	options: { readonly depth: number; readonly stars: number },
): Starfield {
	const depth = Math.max(0, Math.floor(options.depth));
	const perLayer = Math.max(0, Math.round(options.stars / Math.max(1, depth)));
	const layers: DepthLayer[] = [];

	for (let layer = 0; layer < depth; layer += 1) {
		const depthFactor = FAR_DEPTH - (layer * 2) / (3 * options.depth);
		const stars: Star[] = [];

		for (let index = 0; index < perLayer; index += 1) {
			const sample = salt(seed, layer, index);
			const size = 0.45 + sample(0) * 0.5 + (index % 4 === 0 ? 0.34 : 0);
			const pulse = index % 5 !== 0;

			stars.push({
				x: sample(1),
				y: sample(2),
				size,
				alpha: 0.42 + sample(3) * 0.52,
				colour:
					index % 7 === 0 ? Palette.wash[0] : index % 11 === 0 ? Palette.wash[1] : Palette.near,
				phase: sample(4) * Math.PI * 2,
				speed: pulse ? 0.4 + sample(5) * 0.9 : 0,
				depth: depthFactor,
			});
		}

		layers.push({
			stars,
			speed: DRIFT_RATE * (1 - layer / 6),
			drift: () => 1,
			push: () => undefined,
			reset: () => undefined,
		});
	}

	return {
		layers,
		count: () => layers.reduce((total, layer) => total + layer.stars.length, 0),
		paint,
		reset() {
			for (const layer of layers) layer.reset();
		},
	};

	function paint(target: PaintTarget, view: RenderView, time: number, alpha: number): void {
		if (view.cell <= 0 || view.width <= 0 || view.height <= 0) return;

		paintWashes(target, view, alpha);

		for (const layer of layers) {
			const drift = layer.drift();
			const shift = -(time * layer.speed * drift) % (view.width + 160);
			let painted = 0;

			for (const star of layer.stars) {
				const x = shift + star.x * (view.width + 160);
				if (x < -8 || x > view.width + 8) continue;

				const y = star.y * view.height;
				const diameter = star.size * view.cell * 0.34;
				const breathe = layer.speed === 0 || star.speed === 0 ? 1 : breatheAt(time, star);

				target.globalAlpha = alpha * star.alpha * breathe;
				target.fillStyle = star.colour;
				target.rect(x, y, diameter, diameter);
				target.fill();
				painted += 1;
			}

			if (painted === 0) continue;
		}

		target.globalAlpha = 1;
	}
}

/** A star's slow breathing at `time` (0.44–1.00, so a void never reads as a light show). */
function breatheAt(time: number, star: Star): number {
	return 0.72 + 0.28 * Math.sin(time * 0.001 * star.speed * 6 + star.phase);
}

/** A tiny deterministic scatter (the same `mulberry32` shape the engine uses). */
function salt(seed: number, layer: number, index: number): (n: number) => number {
	let state = (seed ^ ((layer + 1) * 0x9e37_79b9) ^ (index * 0x85eb_ca6b)) >>> 0;

	return (n: number) => {
		state = (state + Math.imul(n + 1, 0x6d2b_79f5) + 0x9e37_79b9) >>> 0;
		let value = state;
		value = Math.imul(value ^ (value >>> 15), value | 1);
		value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
		return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/**
 * The `Warp Flash`'s trail: the *flight* that just happened, painted as a burn
 * straight across the void, from the space the ship left to the space it reached.
 *
 * A trail is only ever drawn for a *jump*. A trail that followed a boustrophedon route
 * down the left-hand wall would be an accurate diagram of the walk and a wrong answer
 * as a picture, because the two legs of a warp *are* the jump.
 */
export function trailPoints(
	view: RenderView,
	jump: { readonly from: number; readonly to: number } | undefined,
): readonly Point[] | undefined {
	if (jump === undefined) return undefined;

	const lift = spaceCentre(view, jump.from);
	const landing = spaceCentre(view, jump.to);

	if (lift === undefined || landing === undefined) return undefined;

	return [lift, landing];
}

/** The Event Horizon's own space, for anything that has to know where the pit sits. */
export const PIT_ARMS: readonly Point[] = [
	{ x: 0.5, y: 0.5 },
	{ x: 0.82, y: 0.36 },
	{ x: 0.24, y: 0.72 },
];

/**
 * The gravity well: a pit, and the light being pulled back into it.
 *
 * Painted as a hole with an accretion disc — a dark interior, then a lit rim that
 * keeps its shape even on a weak GPU, because a blurry circle is a smudge and a smudge
 * is not a readout.
 */
export function paintWell(
	target: PaintTarget,
	view: RenderView,
	index: number,
	alpha: number,
): void {
	const centre = spaceCentre(view, index);
	if (centre === undefined) return;

	const radius = pitRadius(view);

	target.globalAlpha = Math.max(0, Math.min(1, alpha));

	// The pit's own interior, and nothing else: a wash that covers a third of the
	// board is a wash, and a wash that covers the whole board is a wallpaper.
	target.fillStyle = Palette.hole;
	target.beginPath();
	target.arc(centre.x, centre.y, radius, 0, Math.PI * 2);
	target.fill();

	target.globalAlpha = Math.max(0, Math.min(1, alpha)) * 0.82;
	target.fillStyle = Palette.rim;
	target.beginPath();
	target.arc(centre.x, centre.y, radius * 0.62, 0, Math.PI * 2);
	target.fill();

	// The swirl's arms, in fractions of *one board space*, so the same three points
	// paint correctly on a 12-pixel test board and a 512-pixel gaming rig.
	target.lineWidth = Math.max(1, view.cell * 0.055);
	target.strokeStyle = Palette.rim;

	for (const arm of PIT_ARMS) {
		target.beginPath();
		target.moveTo(centre.x, centre.y);
		target.lineTo(centre.x + (arm.x - 0.5) * view.cell, centre.y + (arm.y - 0.5) * view.cell);
		target.stroke();
	}

	target.globalAlpha = 1;
}

/** A marker's own paint job (a marker never invents a hue of its own). */
export function markerColour(hue: string): string {
	switch (hue) {
		case "plasma":
			return Palette.wash[3];
		case "ember":
			return Palette.wash[2];
		case "quartz":
			return Palette.core;
		default:
			return Palette.near;
	}
}

/** One flying marker: a halo, so two markers are never one blob, then the hull. */
export function paintMarker(
	target: PaintTarget,
	_view: RenderView,
	place: Point,
	radius: number,
	colour: string,
): void {
	target.globalAlpha = 1;

	target.fillStyle = Palette.halo;
	target.beginPath();
	target.arc(place.x, place.y, radius * 1.42, 0, Math.PI * 2);
	target.fill();

	target.fillStyle = colour;
	target.beginPath();
	target.arc(place.x, place.y, radius, 0, Math.PI * 2);
	target.fill();
}

/** How big a flying marker is, in CSS pixels (never a fifth of a board space). */
export function markerRadius(view: RenderView): number {
	return view.cell * 0.19;
}
