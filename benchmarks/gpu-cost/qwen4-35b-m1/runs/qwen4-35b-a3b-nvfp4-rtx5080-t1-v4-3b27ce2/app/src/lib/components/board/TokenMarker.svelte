<script lang="ts">
	/**
	 * One fleet ship token: absolutely positioned on the board overlay, animated
	 * tile-by-tile with the Web Animations API (Z-lift illusion + landing pulse)
	 * and snapped instantly in `snap` mode (warp exits, reduced motion).
	 * `data-token-pos` mirrors the engine-settled position for E2E assertions.
	 */
	import { hullForSeat } from '$lib/view/fleet';

	import ShipToken from './ShipToken.svelte';

	let {
		playerId,
		seat,
		livery,
		x,
		y,
		size,
		facing,
		mode,
		hopMs,
		trapped,
		warpState,
		dataPos,
		dataTile,
	}: {
		playerId: number;
		seat: number;
		livery: string;
		x: number;
		y: number;
		size: number;
		facing: number;
		mode: 'hop' | 'snap';
		hopMs: number;
		trapped: boolean;
		warpState: 'idle' | 'enter' | 'exit';
		dataPos: number;
		dataTile: number;
	} = $props();

	const hull = $derived(hullForSeat(seat));

	let el = $state<HTMLDivElement | null>(null);
	// Non-reactive previous position: the hop effect must not re-trigger on it.
	let prev: { x: number; y: number } | null = null;

	$effect(() => {
		const node = el;
		if (!node) return;
		const from = prev;
		prev = { x, y };
		node.style.transform = `translate(${x - size / 2}px, ${y - size / 2}px)`;
		if (!from || (from.x === x && from.y === y) || mode === 'snap') {
			return;
		}
		const lift = size * 0.55;
		const midX = (from.x + x) / 2 - size / 2;
		const midY = (from.y + y) / 2 - size / 2 - lift;
		const anim = node.animate(
			[
				{
					transform: `translate(${from.x - size / 2}px, ${from.y - size / 2}px) scale(1)`,
				},
				{
					transform: `translate(${midX}px, ${midY}px) scale(1.16)`,
					offset: 0.55,
					easing: 'cubic-bezier(0.3, 0.1, 0.4, 1)',
				},
				{
					transform: `translate(${x - size / 2}px, ${y - size / 2}px) scale(1.06)`,
					offset: 0.85,
					easing: 'cubic-bezier(0.4, 0.2, 0.3, 1)',
				},
				{ transform: `translate(${x - size / 2}px, ${y - size / 2}px) scale(1)` },
			],
			{ duration: hopMs, easing: 'linear' },
		);
		return () => anim.cancel();
	});
</script>

<div
	bind:this={el}
	class="token-marker"
	class:token-trapped={trapped}
	class:warp-enter={warpState === 'enter'}
	class:warp-exit={warpState === 'exit'}
	style:width={`${size}px`}
	style:height={`${size}px`}
	data-player-id={playerId}
	data-token-pos={dataPos}
	data-token-tile={dataTile}
>
	<div class="token-orient" style:transform={`rotate(${facing}deg)`}>
		<div class="token-body" style:--livery={livery}>
			<ShipToken hull={hull.id} livery={livery} />
		</div>
	</div>
</div>

<style>
	.token-marker {
		position: absolute;
		left: 0;
		top: 0;
		will-change: transform;
		pointer-events: none;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.65));
	}

	.token-orient {
		width: 100%;
		height: 100%;
		transition: transform 140ms ease;
	}

	.token-body {
		width: 100%;
		height: 100%;
	}

	/* Trapped: spiral inward on capture, then a subtle tilted orbital hover. */
	.token-trapped .token-body {
		animation:
			capture-spiral 540ms cubic-bezier(0.3, 0.1, 0.4, 1),
			trapped-hover 2.6s ease-in-out 540ms infinite;
	}

	@keyframes capture-spiral {
		0% {
			transform: rotate(0deg) scale(1.15);
			opacity: 1;
		}
		100% {
			transform: rotate(300deg) scale(0.92);
			opacity: 1;
		}
	}

	@keyframes trapped-hover {
		0%,
		100% {
			transform: rotate(300deg) scale(0.92) translateY(0);
		}
		50% {
			transform: rotate(306deg) scale(0.94) translateY(-7%);
		}
	}

	/* Wormhole enter/exit beats. */
	.warp-enter .token-body {
		animation: token-dive 280ms ease-in forwards;
	}

	.warp-exit .token-body {
		animation: token-emerge 320ms ease-out;
	}

	@keyframes token-dive {
		0% {
			transform: scale(1);
			opacity: 1;
		}
		100% {
			transform: scale(0.12) rotate(140deg);
			opacity: 0.15;
		}
	}

	@keyframes token-emerge {
		0% {
			transform: scale(0.15) rotate(-120deg);
			opacity: 0.2;
		}
		60% {
			transform: scale(1.18) rotate(8deg);
			opacity: 1;
		}
		100% {
			transform: scale(1) rotate(0deg);
			opacity: 1;
		}
	}

	/* Reduced motion: no spiral, hover, dive or emerge — tokens snap. */
	@media (prefers-reduced-motion: reduce) {
		.token-orient {
			transition: none;
		}
		.token-trapped .token-body,
		.warp-enter .token-body,
		.warp-exit .token-body {
			animation: none;
		}
	}
</style>