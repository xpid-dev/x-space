<script lang="ts">
	import type { HullId } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';

	interface Point { x: number; y: number }
	type FlightMode = 'hop' | 'warp' | 'capture';

	let {
		board,
		mode,
		from,
		to,
		hull,
		livery,
		callsign,
		chargeMs = 0,
		durationMs = 800,
	}: {
		board: HTMLDivElement;
		mode: FlightMode;
		from: number;
		to: number;
		hull: HullId;
		livery: string;
		callsign: string;
		chargeMs?: number;
		durationMs?: number;
	} = $props();

	let start = $state<Point>({ x: 0, y: 0 });
	let middle = $state<Point>({ x: 0, y: 0 });
	let end = $state<Point>({ x: 0, y: 0 });
	let size = $state({ width: 0, height: 0 });
	let shipElement = $state<HTMLDivElement>();

	function center(element: Element, bounds: DOMRect): Point {
		const rect = element.getBoundingClientRect();
		return { x: rect.left - bounds.left + rect.width / 2, y: rect.top - bounds.top + rect.height / 2 };
	}

	$effect(() => {
		const update = (): void => {
			const bounds = board.getBoundingClientRect();
			const fromTile = board.querySelector(`[data-space-index="${from}"]`);
			const toTile = board.querySelector(`[data-space-index="${to}"]`);
			if (!fromTile || !toTile) return;
			const fromPoint = center(fromTile, bounds);
			const toPoint = center(toTile, bounds);
			start = fromPoint;
			end = toPoint;
			middle = { x: (fromPoint.x + toPoint.x) / 2, y: (fromPoint.y + toPoint.y) / 2 };
			size = { width: bounds.width, height: bounds.height };
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(board);
		return () => observer.disconnect();
	});

	$effect(() => {
		if (!shipElement || size.width === 0) return;
		const frame = (point: Point, z = 0, rotate = 0, scale = 1, opacity = 1): Keyframe => ({
			transform: `translate(${point.x}px, ${point.y}px) translateZ(${z}px) rotate(${rotate}deg) scale(${scale})`,
			opacity,
		});
		const midpoint = { x: (middle.x + end.x) / 2, y: (middle.y + end.y) / 2 };
		const duration = mode === 'hop' ? 160 : durationMs;
		const charge = mode === 'hop' ? 0 : chargeMs;
		const chargeOffset = charge / duration;
		let travel: Keyframe[];
		if (mode === 'hop') {
			travel = [
				{ ...frame(start), offset: 0 },
				{ ...frame(middle, 30, 9, 1.08), offset: 0.45 },
				{ ...frame(end), offset: 1 },
			];
		} else if (mode === 'warp') {
			travel = [
				{ ...frame(start), offset: 0 },
				{ ...frame(middle), offset: 0.2 },
				{ ...frame(midpoint, 45, 35, 0.35, 0.9), offset: 0.55 },
				{ ...frame(end), offset: 1 },
			];
		} else {
			travel = [
				{ ...frame(start), offset: 0 },
				{ ...frame(middle), offset: 0.2 },
				{ ...frame({ x: end.x + 16, y: end.y - 12 }, 18, 180, 0.6, 0.75), offset: 0.58 },
				{ ...frame(end, 6, 360, 0.25, 0.35), offset: 1 },
			];
		}

		let frames = travel;
		if (charge > 0) {
			frames = [
				{ ...frame(start), opacity: 0, offset: 0 },
				{ ...frame(start), opacity: 0, offset: chargeOffset },
				...travel.map((keyframe, index) => ({
					...keyframe,
					opacity: index === 0 ? 1 : keyframe.opacity,
					offset: index === 0
						? Math.min(1, chargeOffset + 0.0001)
						: chargeOffset + (1 - chargeOffset) * (keyframe.offset ?? 0),
				})),
			];
		}
		const animation = shipElement.animate(frames, {
			duration,
			easing: mode === 'hop' ? 'cubic-bezier(.2,.7,.3,1)' : 'cubic-bezier(.4,0,.2,1)',
			fill: 'both',
		});
		return () => animation.cancel();
	});
</script>

<div class="flight-fx" aria-hidden="true">
	<svg class="flight-vector" width={size.width} height={size.height} viewBox="0 0 {size.width} {size.height}">
		{#if mode === 'warp' && size.width > 0}
			<line x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
			<line class="vector-echo" x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
		{/if}
	</svg>
	{#if mode === 'warp' && size.width > 0}
		<div class="flight-ring entry-ring" style:left="{start.x}px" style:top="{start.y}px" style:animation-duration="{durationMs}ms"></div>
		<div class="flight-ring exit-ring" style:left="{end.x}px" style:top="{end.y}px" style:animation-duration="{durationMs - chargeMs}ms" style:animation-delay="{chargeMs}ms"></div>
	{:else if mode === 'capture' && size.width > 0}
		<div class="flight-ring capture-ring" style:left="{end.x}px" style:top="{end.y}px" style:animation-duration="{durationMs}ms"></div>
	{/if}
	<div class="flight-ship" bind:this={shipElement}>
		<ShipToken {hull} {livery} {callsign} active />
	</div>
</div>

<style>
	.flight-fx { position: absolute; inset: 0; z-index: 30; overflow: hidden; pointer-events: none; perspective: 600px; transform-style: preserve-3d; }
	.flight-vector { position: absolute; inset: 0; overflow: visible; }
	.flight-vector line { stroke: var(--signal-violet); stroke-width: 2; stroke-dasharray: 8 8; opacity: .7; }
	.flight-vector .vector-echo { stroke: var(--signal-ion); stroke-width: 1; stroke-dasharray: 2 12; }
	.flight-ship { position: absolute; left: 0; top: 0; width: 34px; height: 34px; margin: -17px; transform-style: preserve-3d; will-change: transform; }
	.flight-ring { position: absolute; width: 58px; height: 58px; margin: -29px; border: 2px solid var(--signal-violet); border-radius: 50%; box-shadow: 0 0 18px var(--signal-violet), inset 0 0 12px var(--signal-ion); animation: ring-open 800ms ease-out both; }
	.capture-ring { border-color: var(--signal-crimson); box-shadow: 0 0 18px var(--signal-crimson), inset 0 0 12px var(--signal-amber); }
	@keyframes ring-open { 0% { transform: scale(.2) rotate(0); opacity: 0; } 35% { opacity: 1; } 100% { transform: scale(1.5) rotate(180deg); opacity: 0; } }
	@media (prefers-reduced-motion: reduce) { .flight-fx { display: none; } }
</style>
