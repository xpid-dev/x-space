<script lang="ts">
	import {
		BLACK_HOLE_INDEX,
		EARTH_INDEX,
		WORMHOLE_ALPHA_INDEX,
		WORMHOLE_BETA_INDEX,
	} from "$lib/engine/types";
	import { game } from "$lib/stores/game.svelte";
	import { landingEffects } from "./motion";

	/**
	 * Milestone 5 dedicated space-event effects, keyed to `game.lastMove.nonce`
	 * and mounted only in Enhanced Visuals:
	 *  - Wormhole Warp — a hyperspace streak between the wormhole corners plus
	 *    a destination flash;
	 *  - Black Hole Pull — a swirling vortex ring over the trapped ship's tile;
	 *  - Earth Flyby — a floating `+N CR` Mission Grant badge over Earth (N is
	 *    the move's actual grant: 200 bare, 400 on a Wormhole Beta flyby — the
	 *    badge never hard-codes the amount).
	 *
	 * Effect elements are created imperatively and removed when their Web
	 * Animations finish; unmounting (mode toggle, quit) cancels every live
	 * animation and removes every element, so nothing leaks or lingers.
	 *
	 * E2E seams: `data-fx` lists the kinds fired for the current move and
	 * `data-fx-amount` carries the rendered grant — both settle synchronously
	 * with the move, no timing-based sampling needed.
	 */

	interface TilePoint {
		x: number;
		y: number;
		size: number;
		/** Tile top edge in layer coordinates (for anchoring popups above it). */
		top: number;
	}

	let layer = $state<HTMLDivElement | null>(null);
	let fxKinds = $state("");
	let fxAmount = $state("");

	/** Module-scoped so a mode toggle (unmount/remount) never replays a move. */
	let seenNonce = -1;

	/** Live effect elements → their in-flight animations (teardown registry). */
	const effectAnims = new Map<HTMLElement, Set<Animation>>();

	function teardown(): void {
		for (const [element, animations] of effectAnims) {
			for (const animation of animations) animation.cancel();
			element.remove();
		}
		effectAnims.clear();
	}

	/** Appends an effect element and schedules its removal after the last frame. */
	function spawn(element: HTMLElement, animations: readonly Animation[]): void {
		const host = layer;
		if (host === null || animations.length === 0) return;
		host.appendChild(element);
		const pending = new Set(animations);
		effectAnims.set(element, pending);
		for (const animation of animations) {
			void animation.finished
				.catch(() => {})
				.finally(() => {
					pending.delete(animation);
					if (pending.size === 0) {
						effectAnims.delete(element);
						element.remove();
					}
				});
		}
	}

	/** Tile center + size in layer coordinates (layer is inset:0 on the board). */
	function tilePoint(index: number): TilePoint | null {
		const host = layer;
		const tileEl = document.querySelector<HTMLElement>(`[data-tile="${index}"]`);
		if (host === null || tileEl === null) return null;
		const hostRect = host.getBoundingClientRect();
		const rect = tileEl.getBoundingClientRect();
		return {
			x: rect.left + rect.width / 2 - hostRect.left,
			y: rect.top + rect.height / 2 - hostRect.top,
			size: Math.min(rect.width, rect.height),
			top: rect.top - hostRect.top,
		};
	}

	function make(className: string): HTMLElement {
		const element = document.createElement("div");
		element.className = className;
		element.setAttribute("aria-hidden", "true");
		return element;
	}

	/**
	 * Wormhole Warp: a hyperspace streak along the 7↔21 diagonal, a launch glow
	 * at the entry corner, and an arrival flash at the destination.
	 *
	 * The streak must originate at the wormhole the ship *entered*, not its
	 * pre-roll position — a ship that rolled Earth→Alpha→Beta would otherwise
	 * draw a streak from Earth (same column as Beta) that collapses to a vertical
	 * line. A warp always lands on a wormhole corner, so the entry tile is the
	 * opposite corner of `destination`.
	 */
	function fireWarp(destination: number): void {
		const entry =
			destination === WORMHOLE_BETA_INDEX ? WORMHOLE_ALPHA_INDEX : WORMHOLE_BETA_INDEX;
		const origin = tilePoint(entry);
		const dest = tilePoint(destination);
		if (origin === null || dest === null) return;
		const dx = dest.x - origin.x;
		const dy = dest.y - origin.y;
		const distance = Math.hypot(dx, dy);
		const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
		const base = `translate(-50%, -50%) rotate(${angle}deg)`;

		// Launch glow at the entry wormhole.
		const originSize = Math.max(origin.size * 1.1, 44);
		const originGlow = make("fx-flash");
		originGlow.style.left = `${origin.x}px`;
		originGlow.style.top = `${origin.y}px`;
		originGlow.style.width = `${originSize}px`;
		originGlow.style.height = `${originSize}px`;
		const originAnim = originGlow.animate(
			[
				{ transform: "translate(-50%, -50%) scale(0.2)", opacity: 0 },
				{ transform: "translate(-50%, -50%) scale(1)", opacity: 0.9, offset: 0.3 },
				{ transform: "translate(-50%, -50%) scale(1.4)", opacity: 0 },
			],
			{ duration: 480, easing: "cubic-bezier(0.2, 0, 0.2, 1)" },
		);
		spawn(originGlow, [originAnim]);

		// Hyperspace streak along the diagonal.
		const streak = make("fx-warp");
		streak.style.left = `${(origin.x + dest.x) / 2}px`;
		streak.style.top = `${(origin.y + dest.y) / 2}px`;
		streak.style.width = `${distance}px`;
		const streakAnim = streak.animate(
			[
				{ transform: `${base} scaleX(0)`, opacity: 0 },
				{ transform: `${base} scaleX(1)`, opacity: 1, offset: 0.38 },
				{ transform: `${base} scaleX(1)`, opacity: 0.9, offset: 0.62 },
				{ transform: `${base} scaleX(0.15)`, opacity: 0 },
			],
			{ duration: 660, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
		);
		spawn(streak, [streakAnim]);

		// Arrival flash at the destination wormhole.
		const flashSize = Math.max(dest.size * 1.9, 80);
		const flash = make("fx-flash");
		flash.style.left = `${dest.x}px`;
		flash.style.top = `${dest.y}px`;
		flash.style.width = `${flashSize}px`;
		flash.style.height = `${flashSize}px`;
		const flashAnim = flash.animate(
			[
				{ transform: "translate(-50%, -50%) scale(0.15)", opacity: 0 },
				{ transform: "translate(-50%, -50%) scale(0.9)", opacity: 1, offset: 0.3 },
				{ transform: "translate(-50%, -50%) scale(1.8)", opacity: 0 },
			],
			{ duration: 620, easing: "cubic-bezier(0.2, 0, 0.2, 1)" },
		);
		spawn(flash, [flashAnim]);
	}

	/** Black Hole Pull: counter-rotating vortex rings over the trapped ship. */
	function fireVortex(index: number): void {
		const point = tilePoint(index);
		if (point === null) return;
		const size = Math.min(Math.max(point.size * 1.7, 56), 120);
		const vortex = make("fx-vortex");
		vortex.style.left = `${point.x}px`;
		vortex.style.top = `${point.y}px`;
		vortex.style.width = `${size}px`;
		vortex.style.height = `${size}px`;

		const ring = make("fx-vortex-ring");
		const ringReverse = make("fx-vortex-ring fx-vortex-ring--rev");
		const core = make("fx-vortex-core");
		vortex.append(ring, ringReverse, core);

		const lifecycle = vortex.animate(
			[
				{ transform: "translate(-50%, -50%) scale(0.25)", opacity: 0 },
				{ transform: "translate(-50%, -50%) scale(1.05)", opacity: 1, offset: 0.3 },
				{ transform: "translate(-50%, -50%) scale(1)", opacity: 0.95, offset: 0.7 },
				{ transform: "translate(-50%, -50%) scale(1.25)", opacity: 0 },
			],
			{ duration: 1250, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
		);
		spawn(vortex, [lifecycle]);
	}

	/**
	 * Earth Flyby: the Mission Grant badge floats up over Earth, actual amount.
	 * Anchored at the tile's top edge (not its centre) so it never covers the
	 * "Earth (GO)” name while it rises.
	 */
	function fireFlyby(grant: number): void {
		const point = tilePoint(EARTH_INDEX);
		if (point === null) return;
		const badge = make("fx-grant");
		badge.textContent = `+${grant} CR`;
		badge.style.left = `${point.x}px`;
		badge.style.top = `${point.top}px`;
		// Delayed slightly so a concurrent warp streak reads first.
		const anim = badge.animate(
			[
				{ transform: "translate(-50%, -100%) scale(0.7)", opacity: 0 },
				{ transform: "translate(-50%, -150%) scale(1.05)", opacity: 1, offset: 0.25 },
				{ transform: "translate(-50%, -180%) scale(1)", opacity: 1, offset: 0.7 },
				{ transform: "translate(-50%, -240%) scale(0.92)", opacity: 0 },
			],
			{ duration: 1500, delay: 240, easing: "cubic-bezier(0.2, 0, 0.2, 1)", fill: "backwards" },
		);
		spawn(badge, [anim]);
	}

	$effect(() => {
		const move = game.lastMove;
		if (move === null || move.nonce === seenNonce) return;
		seenNonce = move.nonce;
		if (layer === null) return;
		const trapped = game.state?.players[move.playerId]?.inBlackHole === true;
		const effects = landingEffects(move, trapped);
		// Settled-state seams for E2E — set before the (async) visual staging.
		fxKinds = effects.join(",");
		fxAmount = move.grant > 0 ? String(move.grant) : "";
		for (const effect of effects) {
			if (effect === "warp") fireWarp(move.to);
			else if (effect === "vortex") fireVortex(BLACK_HOLE_INDEX);
			else fireFlyby(move.grant);
		}
	});
</script>

<div
	class="fx-layer"
	bind:this={layer}
	data-testid="fx-layer"
	data-fx={fxKinds}
	data-fx-amount={fxAmount}
	aria-hidden="true"
></div>