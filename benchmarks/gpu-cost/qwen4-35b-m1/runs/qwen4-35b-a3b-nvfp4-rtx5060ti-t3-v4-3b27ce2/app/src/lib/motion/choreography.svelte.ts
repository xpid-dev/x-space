/**
 * View-layer choreography director (docs/DESIGN-BRIEF.md §5).
 *
 * The engine settles synchronously before any animation; this director
 * replays emitted GameEvents as staged 3D beats toward that settled state:
 * 3D dice tumble → tile-by-tile flight (Z-lift/banking) → arrival beat →
 * wormhole warp / Black Hole capture spirals, with concurrent Earth flyby
 * badges. Everything cancels cleanly on reset/unmount (zero orphaned
 * timers or animations) and collapses to instant updates under
 * prefers-reduced-motion.
 */

import { hopBank, tokenSlotCenter, toPercent } from "$lib/components/board/geometry";
import { BLACKHOLE_INDEX, BOARD_SIZE, EARTH_INDEX, WORMHOLE_OFFSET } from "$lib/engine/board";
import type { DieFace, GameEvent, GameState } from "$lib/engine/types";
import { planTimeline } from "./timeline";

export interface TokenVisual {
	readonly space: number;
	readonly trapped: boolean;
	readonly hidden: boolean;
}

export type FxKind = "warp" | "capture" | "grant" | "release" | "pulse";

export interface FxState {
	readonly kind: FxKind;
	readonly space: number;
	/** Increments so repeated hits retrigger CSS animations. */
	readonly nonce: number;
}

export interface DiceVisual {
	readonly phase: "idle" | "tumbling" | "settled";
	readonly faces: readonly [DieFace, DieFace] | null;
	readonly tumbleMs: number;
	/** Increments per roll so the total badge re-triggers its lock-in. */
	readonly rollNonce: number;
}

interface TokenHandle {
	readonly element: HTMLElement;
	readonly slot: number;
}

type WarpEvent = Extract<GameEvent, { type: "warp" }>;
type CaptureEvent = Extract<GameEvent, { type: "blackHoleCapture" }>;

const WARP_OUT_RATIO = 0.38;
const WARP_HOLD_RATIO = 0.14;
const HOP_LIFT_PX = 14;

function findEvent<T extends GameEvent["type"]>(
	events: readonly GameEvent[],
	type: T,
): Extract<GameEvent, { type: T }> | undefined {
	return events.find((event): event is Extract<GameEvent, { type: T }> => event.type === type);
}

class Choreographer {
	/** Settled/animated token positions per player (view truth during playback). */
	visual = $state<Record<string, TokenVisual>>({});
	/** Tile-space effects (portal, accretion flare, grant badge, hop pulse). */
	fx = $state<FxState | null>(null);
	dice = $state<DiceVisual>({ phase: "idle", faces: null, tumbleMs: 0, rollNonce: 0 });

	private handles = new Map<string, TokenHandle>();
	private generation = 0;
	private animations = new Set<Animation>();
	private timers = new Map<number, () => void>();
	private fxNonce = 0;
	private rollNonce = 0;

	registerToken(playerId: string, element: HTMLElement, slot: number): void {
		this.handles.set(playerId, { element, slot });
	}

	unregisterToken(playerId: string): void {
		this.handles.delete(playerId);
	}

	/** Rebuild visuals from engine state (match start / scenario setup). */
	syncFromState(state: GameState): void {
		this.generation += 1;
		this.cancelRuntime();
		this.fx = null;
		this.dice = { phase: "idle", faces: null, tumbleMs: 0, rollNonce: this.rollNonce };
		this.visual = this.visualsFor(state);
	}

	/** Snap token visuals to engine state without touching dice/fx. */
	syncVisuals(state: GameState): void {
		this.visual = this.visualsFor(state);
	}

	/** Cancel any in-flight choreography (reset, unmount, rapid input). */
	cancel(): void {
		this.generation += 1;
		this.cancelRuntime();
	}

	/** Free a fuel-burning player visually (explicit burn, no roll). */
	releasePlayer(playerId: string): void {
		const visual = this.visual[playerId];
		if (!visual) return;
		this.setVisual(playerId, { trapped: false });
		this.fireFx("release", visual.space);
	}

	async playTurn(state: GameState, events: readonly GameEvent[]): Promise<void> {
		const generation = ++this.generation;
		this.cancelRuntime();
		const timeline = planTimeline(events);
		const alive = () => generation === this.generation;

		if (this.reducedMotion()) {
			this.applySettled(state, events);
			return;
		}

		// Beat 1 — 3D dice tumble + settle hold + total lock-in.
		const diceEvent = findEvent(events, "dice");
		if (diceEvent) {
			this.rollNonce += 1;
			this.dice = {
				phase: "tumbling",
				faces: diceEvent.faces,
				tumbleMs: timeline.diceTumbleMs,
				rollNonce: this.rollNonce,
			};
		}
		await this.wait(timeline.diceTumbleMs);
		if (!alive()) return;
		if (diceEvent) {
			this.dice = {
				phase: "settled",
				faces: diceEvent.faces,
				tumbleMs: timeline.diceTumbleMs,
				rollNonce: this.rollNonce,
			};
		}
		await this.wait(timeline.diceSettleMs);
		if (!alive()) return;

		// Fuel/auto-fuel escape without flight: release visually right away.
		const escapeEvent = findEvent(events, "blackHoleEscape");
		const move = findEvent(events, "move");
		if (escapeEvent && escapeEvent.via !== "doubles" && !move) {
			this.setVisual(escapeEvent.player, { trapped: false });
			const visual = this.visual[escapeEvent.player];
			this.fireFx("release", visual ? visual.space : BLACKHOLE_INDEX);
		}

		// Beat 2 — tile-by-tile flight with Z-lift/banking + arrival beat.
		if (move) {
			if (escapeEvent) this.setVisual(escapeEvent.player, { trapped: false });
			for (const space of move.path) {
				await this.hop(move.player, space, timeline.perTileMs);
				if (!alive()) return;
				if (space === EARTH_INDEX) this.fireFx("grant", EARTH_INDEX);
				else this.fireFx("pulse", space);
			}
			await this.wait(timeline.arrivalMs);
			if (!alive()) return;
		}

		// Beat 3 — wormhole warp (Earth flyby runs concurrently on the Beta leg).
		const warp = findEvent(events, "warp");
		if (warp) {
			if (warp.from + WORMHOLE_OFFSET >= BOARD_SIZE) this.fireFx("grant", EARTH_INDEX);
			await this.playWarp(warp, timeline.warpMs);
			if (!alive()) return;
		}

		// Beat 4 — Black Hole capture spiral, then tilted orbital hover.
		const capture = findEvent(events, "blackHoleCapture");
		if (capture) {
			await this.playCapture(capture, timeline.captureMs);
			if (!alive()) return;
		}

		this.syncVisuals(state);
	}

	private async hop(playerId: string, space: number, perTileMs: number): Promise<void> {
		const handle = this.handles.get(playerId);
		const visual = this.visual[playerId];
		if (!handle || !visual) {
			this.setVisual(playerId, { space });
			return;
		}
		const from = tokenSlotCenter(visual.space, handle.slot);
		const to = tokenSlotCenter(space, handle.slot);
		// Base style + data-space settle to the hop target immediately; the
		// WAAPI keyframes override left/top/transform while the hop plays.
		this.setVisual(playerId, { space });
		if (perTileMs <= 0 || !handle.element.isConnected) return;
		const bank = hopBank(visual.space, space);
		this.animate(
			handle.element,
			[
				{
					left: toPercent(from.x),
					top: toPercent(from.y),
					transform: "translate(-50%, -50%) translateZ(0px) rotate(0deg) scale(1)",
				},
				{
					offset: 0.55,
					left: toPercent((from.x + to.x) / 2),
					top: toPercent((from.y + to.y) / 2),
					transform: `translate(-50%, -58%) translateZ(${HOP_LIFT_PX}px) rotate(${bank}deg) scale(1.08)`,
				},
				{
					left: toPercent(to.x),
					top: toPercent(to.y),
					transform: "translate(-50%, -50%) translateZ(0px) rotate(0deg) scale(1)",
				},
			],
			perTileMs,
		);
		await this.wait(perTileMs);
	}

	private async playWarp(warp: WarpEvent, warpMs: number): Promise<void> {
		const handle = this.handles.get(warp.player);
		const visual = this.visual[warp.player];
		this.fireFx("warp", warp.from);
		const outMs = Math.round(warpMs * WARP_OUT_RATIO);
		const holdMs = Math.round(warpMs * WARP_HOLD_RATIO);
		const inMs = Math.max(warpMs - outMs - holdMs, 120);
		if (handle && visual) {
			const point = tokenSlotCenter(visual.space, handle.slot);
			this.animate(
				handle.element,
				[
					{
						left: toPercent(point.x),
						top: toPercent(point.y),
						transform: "translate(-50%, -50%) scale(1) rotate(0deg)",
						opacity: "1",
					},
					{
						left: toPercent(point.x),
						top: toPercent(point.y),
						transform: "translate(-50%, -50%) scale(0.05) rotate(240deg)",
						opacity: "0",
					},
				],
				outMs,
				"cubic-bezier(0.5, 0, 0.8, 0.4)",
			);
		}
		await this.wait(outMs);
		// Teleport hidden, shockwave beat, then emerge from the paired portal.
		this.setVisual(warp.player, { space: warp.to, hidden: true });
		await this.wait(holdMs);
		this.fireFx("warp", warp.to);
		this.setVisual(warp.player, { hidden: false });
		const emergeHandle = this.handles.get(warp.player);
		if (emergeHandle) {
			const point = tokenSlotCenter(warp.to, emergeHandle.slot);
			this.animate(
				emergeHandle.element,
				[
					{
						left: toPercent(point.x),
						top: toPercent(point.y),
						transform: "translate(-50%, -50%) scale(0.05) rotate(-180deg)",
						opacity: "0",
					},
					{
						left: toPercent(point.x),
						top: toPercent(point.y),
						transform: "translate(-50%, -50%) scale(1) rotate(0deg)",
						opacity: "1",
					},
				],
				inMs,
				"cubic-bezier(0.2, 0.6, 0.3, 1)",
			);
		}
		await this.wait(inMs);
	}

	private async playCapture(capture: CaptureEvent, captureMs: number): Promise<void> {
		this.fireFx("capture", BLACKHOLE_INDEX);
		const handle = this.handles.get(capture.player);
		if (handle) {
			this.animate(
				handle.element,
				[
					{ transform: "translate(-50%, -50%) rotate(0deg) scale(1)" },
					{ offset: 0.7, transform: "translate(-50%, -50%) rotate(480deg) scale(0.82)" },
					{ transform: "translate(-50%, -50%) rotate(540deg) scale(0.9)" },
				],
				captureMs,
				"cubic-bezier(0.4, 0, 0.6, 1)",
			);
		}
		await this.wait(captureMs);
		this.setVisual(capture.player, { trapped: true });
	}

	private applySettled(state: GameState, events: readonly GameEvent[]): void {
		this.syncVisuals(state);
		const diceEvent = findEvent(events, "dice");
		this.dice = diceEvent
			? { phase: "settled", faces: diceEvent.faces, tumbleMs: 0, rollNonce: this.rollNonce }
			: { phase: "idle", faces: null, tumbleMs: 0, rollNonce: this.rollNonce };
		this.fx = null;
	}

	private visualsFor(state: GameState): Record<string, TokenVisual> {
		const next: Record<string, TokenVisual> = {};
		for (const player of state.players) {
			next[player.id] = {
				space: player.position,
				trapped: player.inBlackHole,
				hidden: false,
			};
		}
		return next;
	}

	private setVisual(playerId: string, patch: Partial<TokenVisual>): void {
		const current = this.visual[playerId];
		if (!current) return;
		this.visual = { ...this.visual, [playerId]: { ...current, ...patch } };
	}

	private fireFx(kind: FxKind, space: number): void {
		this.fxNonce += 1;
		this.fx = { kind, space, nonce: this.fxNonce };
	}

	private reducedMotion(): boolean {
		return (
			typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
		);
	}

	private wait(ms: number): Promise<void> {
		if (ms <= 0) return Promise.resolve();
		return new Promise((resolve) => {
			const id = window.setTimeout(() => {
				this.timers.delete(id);
				resolve();
			}, ms);
			this.timers.set(id, resolve);
		});
	}

	private animate(
		element: HTMLElement,
		keyframes: Keyframe[],
		durationMs: number,
		easing = "cubic-bezier(0.3, 0.6, 0.35, 1)",
	): Animation {
		const animation = element.animate(keyframes, {
			duration: durationMs,
			easing,
			fill: "none",
		});
		this.animations.add(animation);
		const cleanup = () => this.animations.delete(animation);
		animation.finished.then(cleanup, cleanup);
		return animation;
	}

	private cancelRuntime(): void {
		for (const animation of this.animations) {
			animation.cancel();
		}
		this.animations.clear();
		for (const [id, resolve] of this.timers) {
			window.clearTimeout(id);
			resolve();
		}
		this.timers.clear();
	}
}

export const choreographer = new Choreographer();
