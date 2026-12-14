/**
 * Canvas 2D starfield renderer for Enhanced Visuals.
 *
 * Performance guardrails:
 * - devicePixelRatio capped at 2
 * - glow sprites are painted once offscreen and blitted per star
 * - nebula gradients are pre-rendered at quarter resolution
 * - no per-frame allocations beyond tiny transient path/state values
 */
import {
	createStarfield,
	type ShootingStar,
	type StarfieldModel,
	setStarfieldPointer,
	shootingStarAt,
	starAlpha,
	starScreenPosition,
	stepStarfield,
} from "./starfield";

interface StarSprite {
	readonly canvas: HTMLCanvasElement;
	readonly size: number;
}

const MAX_DPR = 2;
const STAR_TINTS: readonly [number, number, number][] = [
	[255, 255, 255],
	[186, 230, 253],
	[221, 214, 254],
	[254, 243, 199],
];
const NEBULA_TINTS: readonly [number, number, number][] = [
	[34, 211, 238],
	[167, 139, 250],
	[251, 113, 133],
];

function makeStarSprite(tint: [number, number, number], radius: number): StarSprite {
	const size = Math.ceil(radius * 6);
	const canvas = document.createElement("canvas");
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const center = size / 2;
		const gradient = ctx.createRadialGradient(center, center, 0, center, center, center);
		gradient.addColorStop(0, "rgba(255, 255, 255, 0.98)");
		gradient.addColorStop(0.22, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0.92)`);
		gradient.addColorStop(0.5, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0.28)`);
		gradient.addColorStop(1, `rgba(${tint[0]}, ${tint[1]}, ${tint[2]}, 0)`);
		ctx.fillStyle = gradient;
		ctx.fillRect(0, 0, size, size);
	}
	return { canvas, size };
}

function buildNebula(width: number, height: number): HTMLCanvasElement | null {
	const scale = 0.25;
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.ceil(width * scale));
	canvas.height = Math.max(1, Math.ceil(height * scale));
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	ctx.globalCompositeOperation = "lighter";
	const blobs: {
		x: number;
		y: number;
		r: number;
		tint: [number, number, number];
		alpha: number;
	}[] = [
		{ x: 0.14, y: 0.16, r: 0.52, tint: NEBULA_TINTS[0] ?? [34, 211, 238], alpha: 0.12 },
		{ x: 0.84, y: 0.22, r: 0.46, tint: NEBULA_TINTS[1] ?? [167, 139, 250], alpha: 0.12 },
		{ x: 0.56, y: 0.92, r: 0.58, tint: NEBULA_TINTS[2] ?? [251, 113, 133], alpha: 0.07 },
		{ x: 0.36, y: 0.62, r: 0.34, tint: NEBULA_TINTS[1] ?? [167, 139, 250], alpha: 0.06 },
	];
	for (const blob of blobs) {
		const cx = canvas.width * blob.x;
		const cy = canvas.height * blob.y;
		const radius = Math.max(canvas.width, canvas.height) * blob.r;
		const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
		gradient.addColorStop(
			0,
			`rgba(${blob.tint[0]}, ${blob.tint[1]}, ${blob.tint[2]}, ${blob.alpha})`,
		);
		gradient.addColorStop(
			0.55,
			`rgba(${blob.tint[0]}, ${blob.tint[1]}, ${blob.tint[2]}, ${blob.alpha * 0.38})`,
		);
		gradient.addColorStop(1, "rgba(0, 0, 0, 0)");
		ctx.fillStyle = gradient;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
	}
	return canvas;
}

export interface StarfieldScene {
	readonly canvas: HTMLCanvasElement;
	readonly model: StarfieldModel;
	resize(): void;
	setPointer(normalizedX: number, normalizedY: number): void;
	step(dtSeconds: number): void;
	draw(): void;
	dispose(): void;
}

export function createStarfieldScene(canvas: HTMLCanvasElement): StarfieldScene | null {
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	let width = Math.max(1, window.innerWidth);
	let height = Math.max(1, window.innerHeight);
	let dpr = Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1));
	let model = createStarfield(width, height);
	let nebula: HTMLCanvasElement | null = null;
	let disposed = false;
	let ctxRef: CanvasRenderingContext2D | null = ctx;

	const sprites: StarSprite[] = STAR_TINTS.flatMap((tint) => [
		makeStarSprite(tint, 0.85),
		makeStarSprite(tint, 1.3),
		makeStarSprite(tint, 1.8),
	]);

	function applySize(): void {
		canvas.width = Math.max(1, Math.round(width * dpr));
		canvas.height = Math.max(1, Math.round(height * dpr));
		ctxRef?.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	function resize(): void {
		if (disposed) return;
		const nextWidth = Math.max(1, window.innerWidth);
		const nextHeight = Math.max(1, window.innerHeight);
		const nextDpr = Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1));
		const sizeChanged =
			nextWidth !== width || nextHeight !== height || Math.abs(nextDpr - dpr) > 0.01;
		width = nextWidth;
		height = nextHeight;
		dpr = nextDpr;
		applySize();
		if (sizeChanged || !nebula) {
			const previousTime = model.time;
			model = createStarfield(width, height);
			model.time = previousTime;
			nebula = buildNebula(width, height);
		}
	}

	function drawShootingStar(shooting: ShootingStar): void {
		if (!ctxRef) return;
		const length = Math.min(width, height) * 0.16;
		const tailX = shooting.x - length * shooting.dx;
		const tailY = shooting.y - length * shooting.dy;
		const gradient = ctxRef.createLinearGradient(tailX, tailY, shooting.x, shooting.y);
		gradient.addColorStop(0, "rgba(186, 230, 253, 0)");
		gradient.addColorStop(0.7, `rgba(186, 230, 253, ${shooting.alpha * 0.5})`);
		gradient.addColorStop(1, `rgba(255, 255, 255, ${shooting.alpha})`);
		ctxRef.strokeStyle = gradient;
		ctxRef.lineWidth = 1.5;
		ctxRef.lineCap = "round";
		ctxRef.beginPath();
		ctxRef.moveTo(tailX, tailY);
		ctxRef.lineTo(shooting.x, shooting.y);
		ctxRef.stroke();
	}

	function draw(): void {
		if (disposed || !ctxRef) return;
		ctxRef.clearRect(0, 0, width, height);

		if (nebula) {
			const driftX = Math.cos(model.time * 0.07) * 18;
			const driftY = Math.sin(model.time * 0.05) * 14;
			ctxRef.globalAlpha = 0.85;
			ctxRef.drawImage(nebula, driftX - 12, driftY - 12, width + 24, height + 24);
			ctxRef.globalAlpha = 1;
		}

		for (const star of model.stars) {
			const position = starScreenPosition(star, model);
			const alpha = starAlpha(star, model.time);
			if (alpha <= 0.015) continue;
			const bucket = star.size < 0.95 ? 0 : star.size < 1.5 ? 1 : 2;
			const sprite = sprites[star.tint * 3 + bucket];
			if (!sprite) continue;
			const drawSize = sprite.size * (0.46 + star.depth * 0.35);
			ctxRef.globalAlpha = alpha;
			ctxRef.drawImage(
				sprite.canvas,
				position.x - drawSize / 2,
				position.y - drawSize / 2,
				drawSize,
				drawSize,
			);
		}
		ctxRef.globalAlpha = 1;

		const shooting = shootingStarAt(model);
		if (shooting) drawShootingStar(shooting);
	}

	resize();

	return {
		canvas,
		get model() {
			return model;
		},
		resize,
		setPointer(normalizedX, normalizedY) {
			setStarfieldPointer(model, normalizedX, normalizedY);
		},
		step(dtSeconds) {
			stepStarfield(model, dtSeconds);
		},
		draw,
		dispose() {
			if (disposed) return;
			disposed = true;
			ctxRef = null;
			nebula = null;
			canvas.width = 1;
			canvas.height = 1;
		},
	};
}
