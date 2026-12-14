<script lang="ts" module>
	export interface ShipView {
		readonly id: string;
		readonly name: string;
		readonly color: string;
		readonly icon: string;
		/** Settled space index the ship occupies right now. */
		readonly space: number;
		/** Its slot (0–3) inside the docked tile's 2×2 token subgrid. */
		readonly slot: number;
		/** Spaces travelled by the current turn's roll, in order (null while idle). */
		readonly path: readonly number[] | null;
	}
</script>

<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { boardAt } from '$lib/engine/board';
	import { chordLeg, flyPath, slotCenter } from './tokenGeometry';
	import { graphics } from '$lib/stores/graphics.svelte';
	import type { GameState } from '$lib/engine/types';

	let { game, ship }: { game: GameState; ship: ShipView } = $props();

	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)', false);

	let anchor = $state<HTMLSpanElement | null>(null);
	let wake = $state<HTMLSpanElement | null>(null);
	/** WAAPI runners of the current fly — empty whenever the ship is idle. */
	let runners: Animation[] = [];
	let start: { space: number; x: number; y: number } | null = null;
	let heardKey: string | null = null;

	/** Settled centre of the token's current sub-slot (board percentages). */
	const settled = $derived(slotCenter(boardAt(ship.space), ship.slot));

	/** Resting CSS position — kept in sync with `settled` (and with the fly-path end). */
	const settledStyle = $derived(
		`left: calc(${settled.x}% - 7px); bottom: calc(${settled.y}% - 7px)`,
	);

	/**
	 * The engine settles the whole turn synchronously; this effect is the
	 * view's only side effect: chase the already-settled destination with a
	 * WAAPI glide through the travelled spaces. Classic HUD keeps the M1
	 * baseline linear glide; Enhanced Visuals re-times the SAME waypoints into
	 * tile-by-tile arcade steps (ease-out into each tile + a dwell, engine
	 * glow and plasma wake riding along) or one hyperlane sweep for warp
	 * chords. Under `prefers-reduced-motion` no animation is created at all —
	 * the token simply renders at its slot (and Enhanced Visuals stays off).
	 * A re-run with the SAME move (e.g. the graphics mode toggled mid-flight)
	 * cancels the old runners instead of restarting the fly, so the board's
	 * `getAnimations()` drains to empty within one probe tick.
	 */
	$effect(() => {
		const g = game;
		const s = ship;
		const node = anchor;
		const wakeNode = wake;
		const destination = settled; // tracked; recreated whenever the game snapshot changes
		const origin = start;
		start = { space: s.space, x: destination.x, y: destination.y };

		const stale = runners;
		runners = [];
		for (const runner of stale) runner.cancel();

		if (!node) return;
		if (!s.path || s.path.length < 2 || origin === null) return;
		const move = g.lastMove;
		if (move === null || move.playerId !== s.id) return;
		if (reducedMotion.current) return;

		const key = `${g.turn}:${move.playerId}:${move.dice[0]}${move.dice[1]}:${move.path.join(',')}`;
		if (key === heardKey) return; // replay of the same snapshot (e.g. a mid-flight mode toggle)
		heardKey = key;

		const points = [origin, ...flyPath(s.path, s.slot)];
		const hops = points.length - 1;
		const pos = (point: { x: number; y: number }) => ({
			left: `calc(${point.x}% - 7px)`,
			bottom: `calc(${point.y}% - 7px)`,
		});

		let keyframes: Record<string, number | string>[];
		let duration: number;

		if (graphics.enhanced) {
			const stepEase = 'cubic-bezier(0.33, 0.64, 0.4, 1)'; // snaps away, eases into the tile
			const warpEase = 'cubic-bezier(0.45, 0.05, 0.3, 1)'; // long hyperlane dive
			const glow = 'drop-shadow(0 0 4px color-mix(in oklab, var(--ship) 85%, transparent))';
			const flyPathWithStart = [origin.space, ...s.path];
			if (chordLeg(flyPathWithStart) !== null) {
				// Wormhole Warp — one hyperlane sweep straight across the void,
				// from the departure tile to the jump target (engine glow max).
				keyframes = [
					{ offset: 0, ...pos(points[0]!), filter: glow, easing: warpEase },
					{ offset: 1, ...pos(points[points.length - 1]!), filter: glow },
				];
				duration = Math.min(1500, 420 + hops * 52);
			} else {
				// Tile-by-tile steps: glide into each tile, dwell, glide on.
				const slice = 1 / hops;
				keyframes = [{ offset: 0, ...pos(points[0]!), filter: glow, easing: stepEase }];
				for (let h = 0; h < hops; h++) {
					const arrive = h === hops - 1 ? 1 : h * slice + slice * 0.84;
					keyframes.push({ offset: arrive, ...pos(points[h + 1]!), filter: glow });
					if (h !== hops - 1) {
						keyframes.push({
							offset: (h + 1) * slice,
							...pos(points[h + 1]!),
							filter: glow,
							easing: stepEase,
						});
					}
				}
				duration = Math.min(1500, 190 + hops * 58);
			}
		} else {
			keyframes = points.map((point, i) => ({
				offset: i / hops,
				...pos(point),
			}));
			duration = Math.min(1500, 150 + hops * 52);
		}

		const fly = node.animate(keyframes, { duration, easing: 'linear' });
		runners.push(fly);
		if (graphics.enhanced && wakeNode !== null) {
			// Plasma wake: a glow halo riding with the ship, fading as it flies.
			// It returns to `opacity: 0` on finish (fill: none), so a resting
			// token is pixel-identical to the Classic HUD rendering.
			const trail = wakeNode.animate(
				[
					{ opacity: 0.75, filter: 'blur(1.5px)' },
					{ opacity: 0.45, filter: 'blur(2.5px)' },
					{ opacity: 0, filter: 'blur(3px)' },
				],
				{ duration: duration + 140, easing: 'linear' },
			);
			runners.push(trail);
		}

		const current = runners;
		void Promise.allSettled(current.map((runner) => runner.finished)).then(() => {
			if (runners !== current) return; // a newer fly (or a mode toggle) already replaced them
			for (const runner of current) runner.cancel(); // drop from getAnimations() once done
			runners = [];
		});
	});
</script>

<span
	bind:this={anchor}
	class="token"
	data-testid={`token-${ship.id}`}
	data-space={ship.space}
	title={`${ship.name} — docked at ${boardAt(ship.space).name}`}
	style={`--ship: ${ship.color}; ${settledStyle}`}
><span class="wake" bind:this={wake}></span
	><span class="glyph">{ship.icon}</span></span>

<style>
	/* Board-level overlay: each token hovers one slot of the docked tile's
	   2×2 subgrid. Pure percentage geometry keeps every ship inside its
	   tile at any viewport width (1440×900 and 768×1024 verified) — and the
	   13 px dots can never trigger a horizontal scrollbar. */
	.token {
		position: absolute;
		width: 13px;
		height: 13px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 9999px;
		background: color-mix(in oklab, var(--ship) 32%, #05070d);
		box-shadow:
			0 0 0 1.5px color-mix(in oklab, var(--ship) 70%, transparent),
			0 0 9px color-mix(in oklab, var(--ship) 45%, transparent);
		will-change: left, bottom;
	}
	.wake {
		position: absolute;
		inset: -5px;
		border-radius: 9999px;
		background: radial-gradient(
			circle,
			color-mix(in oklab, var(--ship) 55%, transparent) 0%,
			transparent 68%
		);
		opacity: 0;
		pointer-events: none;
	}
	.glyph {
		font-size: 8px;
		line-height: 1;
		color: color-mix(in oklab, var(--ship) 80%, white);
	}
</style>
