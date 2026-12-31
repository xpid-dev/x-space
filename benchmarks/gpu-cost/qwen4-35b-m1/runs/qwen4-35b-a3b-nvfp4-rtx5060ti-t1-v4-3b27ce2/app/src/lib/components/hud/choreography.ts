/**
 * View-layer choreography director.
 *
 * Plays staged 3D beats (dice tumble → tile-by-tile flight → warp / capture /
 * Earth-flyby → arrival) over already-settled engine state, per
 * docs/DESIGN-BRIEF.md §5. Never mutates game state; communicates visual
 * tile pins through hooks. Fully cancellable (no orphaned timers/animations)
 * and collapses to instant updates under `prefers-reduced-motion`.
 *
 * Timing note: the ≤3.2s guardrail covers roll + 12-tile flight + arrival;
 * hop duration scales to hit that budget. Wormhole/capture set-pieces run
 * within their own §5 budgets after the flight completes.
 */

import { getContext, setContext } from "svelte";
import type { TurnResult } from "$lib/engine/types";
import { type BoardLayout, type Rect, restPosition } from "../board/geometry";

export interface ChoreographyHooks {
	setVisualTile(playerId: number, tileIndex: number): void;
}

const DICE_TUMBLE_MS = 720;
const DICE_HOLD_MS = 210;

export { DICE_HOLD_MS, DICE_TUMBLE_MS };

const ARRIVAL_MS = 220;
const TURN_BUDGET_MS = 3200;
const HOP_MIN_MS = 160;
const HOP_MAX_MS = 220;
const WARP_MS = 820;
const CAPTURE_MS = 780;
const FLYBY_MS = 700;
const PULSE_MS = 420;

/** Cube orientation (rotateX, rotateY in deg) that presents each die face. */
const FACE_ANGLES: Record<number, { x: number; y: number }> = {
	1: { x: 0, y: 0 },
	2: { x: -90, y: 0 },
	3: { x: 0, y: -90 },
	4: { x: 0, y: 90 },
	5: { x: 90, y: 0 },
	6: { x: 0, y: 180 },
};
const FACE_DEFAULT = { x: 0, y: 0 };

function mod360(value: number): number {
	return ((value % 360) + 360) % 360;
}

function shortestTurn(from: number, to: number): number {
	return from + (((to - from + 540) % 360) - 180);
}

function dieTransform(angle: { x: number; y: number; z: number }, scale = 1): string {
	return `rotateX(${angle.x}deg) rotateY(${angle.y}deg) rotateZ(${angle.z}deg) scale3d(${scale}, ${scale}, ${scale})`;
}

function tokenTransform(x: number, y: number, facing: number, lift: number, scale: number): string {
	return `translate(${x}px, ${y}px) translateZ(${lift}px) rotate(${facing}deg) scale(${scale})`;
}

const REST_SHADOW = "drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65))";
const PULSE_CLASSES = [
	"tile-hop",
	"tile-landing",
	"tile-fuel",
	"tile-strain",
	"tile-portal",
	"tile-accretion",
];

export class Choreographer {
	#tileEls: (HTMLElement | null)[] = [];
	#tokenEls: (HTMLElement | null)[] = [];
	#dieEls: HTMLElement[] = [];
	#fxEl: HTMLElement | null = null;
	#layout: () => BoardLayout | null = () => null;
	#facings: number[] = [0, 0, 0, 0];
	#dieAngles: { x: number; y: number; z: number }[] = [
		{ x: 0, y: 0, z: 0 },
		{ x: 0, y: 0, z: 0 },
	];
	#anims = new Set<Animation>();
	#timers = new Map<number, () => void>();
	#fxNodes: HTMLElement[] = [];
	#cancelled = false;

	// ——— registration (called from component effects) ———

	registerTiles(els: (HTMLElement | null)[]): void {
		this.#tileEls = els;
	}

	registerTokens(els: (HTMLElement | null)[]): void {
		this.#tokenEls = els;
	}

	registerDice(els: HTMLElement[]): void {
		this.#dieEls = els;
	}

	registerFx(el: HTMLElement | null): void {
		this.#fxEl = el;
	}

	registerLayout(provider: () => BoardLayout | null): void {
		this.#layout = provider;
	}

	// ——— turn playback ———

	async playTurn(playerId: number, result: TurnResult, hooks: ChoreographyHooks): Promise<void> {
		this.#cancelled = false;
		this.#clearFxClasses();

		if (this.#reducedMotion()) {
			hooks.setVisualTile(playerId, result.landedOn);
			this.#setDiceInstant(result.dice);
			return;
		}

		const layout = this.#layout();
		const token = this.#tokenEls[playerId];
		if (!layout || !token) {
			hooks.setVisualTile(playerId, result.landedOn);
			return;
		}

		// Beat 1 — 3D dice tumble, then the mandated settle hold before the
		// flight beat (DiceTray locks the TOTAL badge on the same timeline).
		await this.#tumbleDice(result.dice);
		if (this.#halted()) return;
		await this.#delay(DICE_HOLD_MS);
		if (this.#halted()) return;

		// Beat 2 — tile-by-tile flight with Z-lift/banking per hop.
		const first = result.steps[0];
		if (first !== undefined) {
			const hopMs = this.#hopDuration(result.steps.length);
			let visual = (first + 27) % 28;
			for (const to of result.steps) {
				await this.#hop(token, playerId, layout, visual, to, hopMs, hooks);
				visual = to;
				if (this.#halted()) return;
				if (to === 0) this.#earthFlyby(layout);
			}
		}

		// Beat 3 — special-space set-pieces.
		const warp = result.wormholeWarp;
		if (warp) {
			await this.#warp(playerId, layout, warp, hooks);
			if (this.#halted()) return;
		} else if (result.blackHole === "captured") {
			await this.#capture(token, playerId, layout, result.landedOn);
			if (this.#halted()) return;
		} else if (result.blackHole === "escaped-fuel" || result.blackHole === "escaped-auto") {
			this.#pulseTile(result.landedOn, "tile-fuel");
		} else if (result.blackHole === "trapped") {
			this.#pulseTile(result.landedOn, "tile-strain");
		}

		// Beat 4 — arrival pulse + brief readable hold.
		await this.#arrival(token, playerId, layout, result.landedOn);
	}

	cancel(): void {
		this.#cancelled = true;
		for (const anim of this.#anims) anim.cancel();
		this.#anims.clear();
		for (const [id, run] of this.#timers) {
			clearTimeout(id);
			run();
		}
		this.#timers.clear();
		for (const node of this.#fxNodes) node.remove();
		this.#fxNodes = [];
		this.#clearFxClasses();
		this.#facings = [0, 0, 0, 0];
	}

	/**
	 * Cancellation read, routed through a method so TypeScript's control-flow
	 * analysis cannot narrow the flag across awaits (cancel() may land at any
	 * beat boundary).
	 */
	#halted(): boolean {
		return this.#cancelled;
	}

	// ——— beats ———

	async #tumbleDice(faces: readonly [number, number]): Promise<void> {
		if (this.#dieEls.length === 0) return;
		const runs: Promise<void>[] = [];
		faces.forEach((face, index) => {
			const el = this.#dieEls[index];
			if (el) runs.push(this.#tumbleDie(el, index, face));
		});
		await Promise.all(runs);
	}

	async #tumbleDie(el: HTMLElement, index: number, face: number): Promise<void> {
		const current = this.#dieAngles[index] ?? { x: 0, y: 0, z: 0 };
		const target = FACE_ANGLES[face] ?? FACE_DEFAULT;
		const end = {
			x: current.x + 720 + mod360(target.x - current.x),
			y: current.y + 720 + mod360(target.y - current.y),
			z: current.z + 360,
		};
		const mid = { x: end.x - 110, y: end.y - 80, z: end.z - 140 };
		const anim = el.animate(
			[
				{ transform: dieTransform(current), offset: 0, easing: "cubic-bezier(0.3, 0.1, 0.4, 1)" },
				{
					transform: dieTransform(mid, 1.06),
					offset: 0.62,
					easing: "cubic-bezier(0.3, 0, 0.3, 1)",
				},
				{ transform: dieTransform(end), offset: 1 },
			],
			{ duration: DICE_TUMBLE_MS, fill: "none" },
		);
		await this.#run(anim);
		if (this.#halted()) return;
		el.style.transform = dieTransform(end);
		this.#dieAngles[index] = { x: mod360(end.x), y: mod360(end.y), z: mod360(end.z) };
	}

	#setDiceInstant(faces: readonly [number, number]): void {
		faces.forEach((face, index) => {
			const target = FACE_ANGLES[face] ?? FACE_DEFAULT;
			const angle = { x: target.x, y: target.y, z: 0 };
			const el = this.#dieEls[index];
			if (el) el.style.transform = dieTransform(angle);
			this.#dieAngles[index] = angle;
		});
	}

	async #hop(
		token: HTMLElement,
		playerId: number,
		layout: BoardLayout,
		from: number,
		to: number,
		durationMs: number,
		hooks: ChoreographyHooks,
	): Promise<void> {
		const a = restPosition(layout, playerId, from);
		const b = restPosition(layout, playerId, to);
		const facing0 = this.#facings[playerId] ?? 0;
		const heading = shortestTurn(facing0, (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 90);
		const lift = Math.min(20, layout.tokenSize * 0.9);
		const anim = token.animate(
			[
				{
					transform: tokenTransform(a.x, a.y, facing0, 0, 1),
					filter: REST_SHADOW,
					offset: 0,
					easing: "cubic-bezier(0.4, 0, 0.6, 1)",
				},
				{
					transform: tokenTransform((a.x + b.x) / 2, (a.y + b.y) / 2, heading, lift, 1.14),
					filter: `drop-shadow(0 ${lift + 9}px ${lift}px rgba(0, 0, 0, 0.5))`,
					offset: 0.55,
					easing: "cubic-bezier(0.4, 0, 0.6, 1)",
				},
				{ transform: tokenTransform(b.x, b.y, heading, 0, 1), filter: REST_SHADOW, offset: 1 },
			],
			{ duration: durationMs, fill: "none" },
		);
		this.#pulseTile(from);
		this.#pulseTile(to);
		await this.#run(anim);
		if (this.#halted()) return;
		token.style.transform = tokenTransform(b.x, b.y, heading, 0, 1);
		this.#facings[playerId] = heading;
		hooks.setVisualTile(playerId, to);
	}

	async #warp(
		playerId: number,
		layout: BoardLayout,
		warp: NonNullable<TurnResult["wormholeWarp"]>,
		hooks: ChoreographyHooks,
	): Promise<void> {
		const token = this.#tokenEls[playerId];
		const exitTile = layout.tiles[warp.to];
		if (!token || !exitTile) return;
		const entryEl = this.#tileEls[warp.from];
		entryEl?.classList.add("tile-portal");
		const entry = restPosition(layout, playerId, warp.from);
		const exit = restPosition(layout, playerId, warp.to);
		const facing = this.#facings[playerId] ?? 0;
		const glow = "drop-shadow(0 0 10px rgba(143, 123, 255, 0.8))";
		const anim = token.animate(
			[
				{
					transform: tokenTransform(entry.x, entry.y, facing, 0, 1),
					filter: REST_SHADOW,
					opacity: 1,
					offset: 0,
					easing: "cubic-bezier(0.5, 0, 0.8, 0.4)",
				},
				{
					transform: tokenTransform(entry.x, entry.y, facing, 6, 0.16),
					filter: glow,
					opacity: 0.55,
					offset: 0.3,
					easing: "cubic-bezier(0.2, 0.6, 0.3, 1)",
				},
				{
					transform: tokenTransform(
						(entry.x + exit.x) / 2,
						(entry.y + exit.y) / 2,
						facing,
						10,
						0.5,
					),
					filter: glow,
					opacity: 0.85,
					offset: 0.64,
					easing: "cubic-bezier(0.2, 0.6, 0.3, 1)",
				},
				{
					transform: tokenTransform(exit.x, exit.y, facing, 0, 1),
					filter: REST_SHADOW,
					opacity: 1,
					offset: 1,
				},
			],
			{ duration: WARP_MS, fill: "none" },
		);
		this.#spawnRing(exitTile, "fx-ring-violet");
		if (warp.grant) {
			this.#later(WARP_MS * 0.5, () => {
				if (!this.#halted()) this.#earthFlyby(layout);
			});
		}
		await this.#run(anim);
		if (this.#halted()) return;
		token.style.transform = tokenTransform(exit.x, exit.y, facing, 0, 1);
		hooks.setVisualTile(playerId, warp.to);
		await this.#delay(160);
		if (!this.#halted()) entryEl?.classList.remove("tile-portal");
	}

	async #capture(
		token: HTMLElement,
		playerId: number,
		layout: BoardLayout,
		tileIndex: number,
	): Promise<void> {
		const tileEl = this.#tileEls[tileIndex];
		tileEl?.classList.add("tile-accretion");
		const pos = restPosition(layout, playerId, tileIndex);
		const facing = this.#facings[playerId] ?? 0;
		const anim = token.animate(
			[
				{
					transform: tokenTransform(pos.x, pos.y, facing, 0, 1),
					filter: REST_SHADOW,
					offset: 0,
					easing: "ease-in",
				},
				{
					transform: tokenTransform(pos.x - 5, pos.y - 4, facing + 210, -7, 0.7),
					filter: "drop-shadow(0 0 9px rgba(255, 92, 119, 0.75))",
					offset: 0.52,
					easing: "ease-out",
				},
				{
					transform: tokenTransform(pos.x, pos.y, facing + 360, 0, 0.94),
					filter: REST_SHADOW,
					offset: 1,
				},
			],
			{ duration: CAPTURE_MS, fill: "none" },
		);
		await this.#run(anim);
		if (this.#halted()) return;
		token.style.transform = tokenTransform(pos.x, pos.y, facing, 0, 0.94);
		this.#later(260, () => tileEl?.classList.remove("tile-accretion"));
	}

	async #arrival(
		token: HTMLElement,
		playerId: number,
		layout: BoardLayout,
		tileIndex: number,
	): Promise<void> {
		const pos = restPosition(layout, playerId, tileIndex);
		const facing = this.#facings[playerId] ?? 0;
		this.#pulseTile(tileIndex, "tile-landing");
		const anim = token.animate(
			[
				{ transform: tokenTransform(pos.x, pos.y, facing, 0, 1), offset: 0, easing: "ease-out" },
				{
					transform: tokenTransform(pos.x, pos.y, facing, 4, 1.16),
					offset: 0.45,
					easing: "ease-in",
				},
				{ transform: tokenTransform(pos.x, pos.y, facing, 0, 1), offset: 1 },
			],
			{ duration: ARRIVAL_MS, fill: "none" },
		);
		await this.#run(anim);
		if (!this.#halted()) token.style.transform = tokenTransform(pos.x, pos.y, facing, 0, 1);
	}

	// ——— helpers ———

	#hopDuration(steps: number): number {
		const available = TURN_BUDGET_MS - (DICE_TUMBLE_MS + DICE_HOLD_MS) - ARRIVAL_MS;
		const per = Math.floor(available / Math.max(1, steps));
		return Math.min(HOP_MAX_MS, Math.max(HOP_MIN_MS, per));
	}

	#earthFlyby(layout: BoardLayout): void {
		const tile = layout.tiles[0];
		if (!tile || !this.#fxEl) return;
		this.#spawnRing(tile, "fx-ring-earth");
		const badge = document.createElement("div");
		badge.className = "fx-badge";
		badge.textContent = "+200 CR";
		badge.style.left = `${tile.x + tile.w / 2}px`;
		badge.style.top = `${Math.max(4, tile.y + tile.h * 0.24)}px`;
		this.#fxEl.appendChild(badge);
		this.#fxNodes.push(badge);
		const anim = badge.animate(
			[
				{ transform: "translate(-50%, 4px) scale(0.7)", opacity: 0 },
				{ transform: "translate(-50%, -8px) scale(1)", opacity: 1, offset: 0.25 },
				{ transform: "translate(-50%, -34px) scale(1)", opacity: 0 },
			],
			{ duration: FLYBY_MS, easing: "ease-out", fill: "none" },
		);
		const remove = (): void => badge.remove();
		void anim.finished.then(remove, remove);
	}

	#spawnRing(tile: Rect, className: string): void {
		if (!this.#fxEl) return;
		const ring = document.createElement("div");
		ring.className = `fx-ring ${className}`;
		ring.style.left = `${tile.x + tile.w / 2}px`;
		ring.style.top = `${tile.y + tile.h / 2}px`;
		this.#fxEl.appendChild(ring);
		this.#fxNodes.push(ring);
		this.#later(900, () => ring.remove());
	}

	#pulseTile(tileIndex: number, className = "tile-hop"): void {
		const el = this.#tileEls[tileIndex];
		if (!el) return;
		for (const pulse of PULSE_CLASSES) el.classList.remove(pulse);
		el.classList.add(className);
		this.#later(PULSE_MS, () => el.classList.remove(className));
	}

	#clearFxClasses(): void {
		for (const el of this.#tileEls) {
			for (const pulse of PULSE_CLASSES) el?.classList.remove(pulse);
		}
	}

	#run(anim: Animation): Promise<void> {
		this.#anims.add(anim);
		const settle = (): void => {
			this.#anims.delete(anim);
		};
		return new Promise<void>((resolve) => {
			void anim.finished.then(
				() => {
					settle();
					resolve();
				},
				() => {
					settle();
					resolve();
				},
			);
		});
	}

	#delay(ms: number): Promise<void> {
		return new Promise<void>((resolve) => this.#later(ms, resolve));
	}

	/** Tracked timeout: runs `fn` after `ms`, or immediately on cancel. */
	#later(ms: number, fn: () => void): void {
		const id = window.setTimeout(() => {
			this.#timers.delete(id);
			fn();
		}, ms);
		this.#timers.set(id, fn);
	}

	#reducedMotion(): boolean {
		return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	}
}

const CHOREO_CONTEXT = "xspace-choreographer";

export function provideChoreographer(choreographer: Choreographer): void {
	setContext(CHOREO_CONTEXT, choreographer);
}

export function useChoreographer(): Choreographer {
	const choreographer = getContext<Choreographer | undefined>(CHOREO_CONTEXT);
	if (!choreographer) throw new Error("Choreographer context missing");
	return choreographer;
}
