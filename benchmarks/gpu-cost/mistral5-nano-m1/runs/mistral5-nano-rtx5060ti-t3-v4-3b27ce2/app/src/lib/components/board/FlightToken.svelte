<script lang="ts">
	import type { Player } from '$lib/engine/types';
	import type { FlightRecord } from '$lib/stores/game.svelte';
	import ShipToken from './ShipToken.svelte';

	let {
		player,
		flight,
		stage,
	}: {
		player: Player;
		flight: FlightRecord;
		stage?: HTMLElement;
	} = $props();

	let element: HTMLDivElement | undefined = $state();

	interface Point {
		x: number;
		y: number;
	}

	function tileCenter(host: HTMLElement, index: number): Point | null {
		const tile = host.querySelector<HTMLElement>(`[data-testid="tile-${index}"]`);
		if (!tile) return null;
		const tileRect = tile.getBoundingClientRect();
		const hostRect = host.getBoundingClientRect();
		return {
			x: tileRect.left - hostRect.left + tileRect.width / 2,
			y: tileRect.top - hostRect.top + tileRect.height / 2,
		};
	}

	$effect(() => {
		const host = stage;
		const node = element;
		if (!host || !node) return;
		const resolved: Point[] = [];
		for (const index of flight.path) {
			const point = tileCenter(host, index);
			if (!point) return;
			resolved.push(point);
		}
		const origin = resolved[0];
		if (!origin) return;
		node.style.left = `${origin.x}px`;
		node.style.top = `${origin.y}px`;

		let keyframes: Keyframe[];
		if (flight.kind === 'capture') {
			keyframes = [
				{ offset: 0, transform: 'translate(0px, 0px) translateZ(0px) rotate(0deg) scale(1)' },
				{ offset: 0.65, transform: 'translate(0px, 0px) translateZ(18px) rotate(270deg) scale(0.72)' },
				{ offset: 1, transform: 'translate(0px, 0px) translateZ(0px) rotate(540deg) scale(0.55)' },
			];
		} else if (flight.kind === 'warp') {
			keyframes = resolved.map((point, index) => {
				const progress = index / Math.max(1, resolved.length - 1);
				const lift = Math.sin(progress * Math.PI) * 34;
				const bank = Math.sin(progress * Math.PI * 2) * 18;
				return {
					offset: progress,
					transform: `translate(${point.x - origin.x}px, ${point.y - origin.y}px) translateZ(${lift}px) rotateX(${lift / 2}deg) rotateZ(${bank}deg)`,
				};
			});
		} else {
			const destination = resolved[1] ?? origin;
			const dx = destination.x - origin.x;
			const dy = destination.y - origin.y;
			keyframes = [
				{ offset: 0, transform: 'translate(0px, 0px) translateZ(0px) rotateX(0deg) rotateZ(0deg)' },
				{ offset: 0.45, transform: `translate(${dx / 2}px, ${dy / 2}px) translateZ(24px) rotateX(18deg) rotateZ(-12deg)` },
				{ offset: 1, transform: `translate(${dx}px, ${dy}px) translateZ(0px) rotateX(0deg) rotateZ(0deg)` },
			];
		}

		const animation = node.animate(keyframes, {
			duration: flight.durationMs,
			easing: flight.kind === 'hop' ? 'ease-in-out' : 'linear',
			fill: 'forwards',
		});
		return () => animation.cancel();
	});
</script>

<div
	class="flight-token"
	bind:this={element}
	data-testid={`flight-ship-${player.id}`}
	data-flight-active="true"
	data-flight-from={flight.from}
	data-flight-to={flight.to}
	data-flight-path={flight.path.join(',')}
	data-flight-kind={flight.kind}
	aria-label={`${player.callsign} in flight`}
>
	<ShipToken
		{player}
		position={flight.from}
		active
		testId={`flight-hull-${player.id}`}
	/>
</div>

<style>
	.flight-token {
		position: absolute;
		z-index: 20;
		width: 32px;
		height: 32px;
		margin: -16px 0 0 -16px;
		pointer-events: none;
		perspective: 800px;
		transform-style: preserve-3d;
	}

	.flight-token :global(.ship-token) {
		width: 30px;
		height: 30px;
	}

	@media (prefers-reduced-motion: reduce) {
		.flight-token {
			display: none;
		}
	}
</style>
