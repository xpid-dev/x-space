<script lang="ts">
	import { gameStore, type MovementEvent } from "$lib/stores/game.svelte";
	import { noteWaapiEnd, noteWaapiStart } from "./animation-stats";
	import { walkEndMs } from "./movement";

	/**
	 * Enhanced-mode special effects (M5): DOM elements animated with the Web
	 * Animations API — no second rAF loop, no canvas — keyed off the SAME
	 * settled movement events the board already animates:
	 *
	 * - **Wormhole Warp** (`ev.warp`, 7↔21): a hyperspace streak races from
	 *   the near mouth to the far one, then an arrival flash blooms there.
	 * - **Black Hole Pull** (`ev.trapped`, tile 14): concentric vortex rings
	 *   spiral inward around a swallowing core.
	 * - **Earth Flyby** (`ev.grant > 0`): a floating `+200 CR` badge rises
	 *   from Earth.
	 *
	 * Every animation is tracked (test-seam `waapiLive`), settles back to
	 * zero on finish OR cancel, and the layer cancels everything in flight
	 * on unmount — a mid-game mode toggle can never leave orphaned effects.
	 * The layer is `pointer-events: none` and `aria-hidden`: pure garnish,
	 * never an input target (QA-1/2/8 stay safe).
	 */

	interface Point {
		x: number;
		y: number;
	}

	let { tileCenter }: { tileCenter: (index: number) => Point | null } = $props();

	let layerEl = $state<HTMLDivElement | null>(null);
	// The flyby badge lives ABOVE dialogs (z-60 vs z-50): a Mission Grant is a
	// reward notification, and passing Earth often lands on a buyable space —
	// the badge must read even while the dialog owns the turn. Pointer-events
	// stay off, so it can never block a dialog button.
	let overlayEl = $state<HTMLDivElement | null>(null);
	const live = new Set<Animation>();
	// Elements we appended imperatively (Svelte never manages them) — tracked
	// so teardown removes each one without touching Svelte's own DOM.
	const spawned = new Set<HTMLElement>();
	// Ignore moves that settled BEFORE the layer mounted (a mid-game toggle
	// to Enhanced must not replay the previous roll's effects).
	let seenId = gameStore.movement?.id ?? 0;

	interface SpawnSpec {
		readonly className: string;
		readonly testId?: string;
		readonly text?: string;
		readonly styles: Readonly<Record<string, string>>;
		readonly frames: readonly Keyframe[];
		readonly options: KeyframeAnimationOptions;
		/** Render above dialogs (flyby badge) instead of in board space. */
		readonly overlay?: boolean;
	}

	/** Creates one effect element, animates it, and guarantees its teardown. */
	function spawn(spec: SpawnSpec): void {
		const host = spec.overlay === true ? overlayEl : layerEl;
		if (host === null) return;
		const el = document.createElement("div");
		el.className = spec.className;
		el.setAttribute("aria-hidden", "true");
		if (spec.testId !== undefined) el.setAttribute("data-testid", spec.testId);
		if (spec.text !== undefined) el.textContent = spec.text;
		for (const [prop, value] of Object.entries(spec.styles)) {
			el.style.setProperty(prop, value);
		}
		host.append(el);
		spawned.add(el);
		// Shallow copy: animate() wants a mutable keyframe list.
		const animation = el.animate([...spec.frames], spec.options);
		live.add(animation);
		noteWaapiStart();
		const settle = (): void => {
			live.delete(animation);
			spawned.delete(el);
			noteWaapiEnd();
			el.remove();
		};
		// `finished` resolves on finish and rejects on cancel — both settle.
		animation.finished.then(settle, settle);
	}

	/** Wormhole Warp: streak from the landing mouth to the far mouth + flash. */
	function spawnWarp(ev: MovementEvent, delay: number): void {
		const warp = ev.warp;
		if (warp === null) return;
		const from = tileCenter(warp[0]);
		const to = tileCenter(warp[1]);
		if (from === null || to === null) return;
		const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
		const tilt = `rotate(${angle}deg)`;
		spawn({
			className: "fx-warp-streak",
			testId: "fx-warp-streak",
			styles: {
				left: `${from.x}px`,
				top: `${from.y - 2}px`,
				width: `${Math.hypot(to.x - from.x, to.y - from.y)}px`,
				height: "4px",
			},
			frames: [
				{ transform: `${tilt} scaleX(0)`, opacity: 0 },
				{ transform: `${tilt} scaleX(1)`, opacity: 1, offset: 0.5 },
				{ transform: `${tilt} scaleX(1)`, opacity: 0 },
			],
			options: { delay, duration: 540, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" },
		});
		spawn({
			className: "fx-warp-flash",
			testId: "fx-warp-flash",
			styles: { left: `${to.x}px`, top: `${to.y}px` },
			frames: [
				{ transform: "translate(-50%, -50%) scale(0.2)", opacity: 0 },
				{ transform: "translate(-50%, -50%) scale(1.55)", opacity: 0.9, offset: 0.35 },
				{ transform: "translate(-50%, -50%) scale(2.1)", opacity: 0 },
			],
			options: { delay: delay + 320, duration: 520, easing: "ease-out", fill: "backwards" },
		});
	}

	/** Black Hole Pull: three rings spiral inward around a swallowing core. */
	function spawnVortex(tileIndex: number, delay: number): void {
		const center = tileCenter(tileIndex);
		if (center === null) return;
		const rings: ReadonlyArray<readonly [size: number, duration: number, spin: number]> = [
			[118, 1050, -300],
			[84, 900, 260],
			[54, 760, -220],
		];
		rings.forEach(([size, duration, spin], i) => {
			spawn({
				className: "fx-vortex-ring",
				testId: "fx-vortex-ring",
				styles: {
					left: `${center.x}px`,
					top: `${center.y}px`,
					width: `${size}px`,
					height: `${size}px`,
				},
				frames: [
					{ transform: "translate(-50%, -50%) scale(1.45) rotate(0deg)", opacity: 0 },
					{
						transform: `translate(-50%, -50%) scale(1) rotate(${spin * 0.2}deg)`,
						opacity: 0.95,
						offset: 0.3,
					},
					{
						transform: `translate(-50%, -50%) scale(0.1) rotate(${spin}deg)`,
						opacity: 0,
					},
				],
				options: {
					delay: delay + i * 140,
					duration,
					easing: "cubic-bezier(0.5, 0, 0.15, 1)",
					fill: "backwards",
				},
			});
		});
		spawn({
			className: "fx-vortex-core",
			styles: { left: `${center.x}px`, top: `${center.y}px` },
			frames: [
				{ transform: "translate(-50%, -50%) scale(0.3)", opacity: 0 },
				{ transform: "translate(-50%, -50%) scale(1)", opacity: 0.85, offset: 0.4 },
				{ transform: "translate(-50%, -50%) scale(0.2)", opacity: 0 },
			],
			options: { delay, duration: 950, easing: "ease-in-out", fill: "backwards" },
		});
	}

	/** Earth Flyby: the grant badge rises from Earth and dissolves. */
	function spawnBadge(grant: number, delay: number): void {
		const center = tileCenter(0);
		if (center === null) return;
		spawn({
			className: "fx-badge",
			testId: "fx-badge",
			text: `+${grant} CR`,
			overlay: true,
			styles: { left: `${center.x}px`, top: `${center.y}px` },
			frames: [
				{ transform: "translate(-50%, -50%) translateY(12px) scale(0.7)", opacity: 0 },
				{
					transform: "translate(-50%, -50%) translateY(-4px) scale(1.08)",
					opacity: 1,
					offset: 0.3,
				},
				{
					transform: "translate(-50%, -50%) translateY(-16px) scale(1)",
					opacity: 1,
					offset: 0.7,
				},
				{ transform: "translate(-50%, -50%) translateY(-46px) scale(0.96)", opacity: 0 },
			],
			options: { delay, duration: 1300, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
		});
	}

	// Fire effects for each NEW settled move, timed to land with the ship
	// (the shared walkEndMs formula keeps streak/vortex/badge in sync with
	// the board's own token flight).
	$effect(() => {
		const ev = gameStore.movement;
		if (ev === null || ev.id <= seenId) return;
		seenId = ev.id;
		const warp = ev.warp !== null;
		const cardJump = ev.cardJump !== null;
		const walkEnd = walkEndMs(ev.path.length, warp, cardJump);
		if (ev.warp !== null) spawnWarp(ev, Math.max(0, walkEnd - 240));
		if (ev.trapped) spawnVortex(ev.path[ev.path.length - 1] ?? 14, walkEnd + 40);
		if (ev.grant > 0) spawnBadge(ev.grant, walkEnd + 60);
	});

	// Unmount (mode toggle / new game / route change): cancel every effect in
	// flight and strip both layers — waapiLive returns to 0, provably.
	$effect(() => {
		return () => {
			for (const animation of live) animation.cancel();
			live.clear();
			// cancel() settles asynchronously (promise rejection), so remove
			// every element we own right now as well — nothing lingers.
			for (const el of spawned) el.remove();
			spawned.clear();
		};
	});
</script>

<div class="effects-layer" bind:this={layerEl} data-testid="effects-layer" aria-hidden="true"></div>
<div
	class="effects-overlay"
	bind:this={overlayEl}
	data-testid="effects-overlay"
	aria-hidden="true"
></div>