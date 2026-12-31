<script lang="ts">
	import type { HullClass } from '../../engine/types';
	import HullIcon from './HullIcon.svelte';

	interface Props {
		hull: HullClass;
		color: string;
		glow: string;
		size: number;
		x: number;
		y: number;
		/** Transition duration for the tile-to-tile translate. */
		moveMs: number;
		warping: boolean;
		trapped: boolean;
		active: boolean;
		/** Increments per hop — retriggers the Z-lift/bank flourish. */
		hopSeq: number;
		playerId: string;
		space: number;
	}

	let {
		hull,
		color,
		glow,
		size,
		x,
		y,
		moveMs,
		warping,
		trapped,
		active,
		hopSeq,
		playerId,
		space
	}: Props = $props();

	let hullEl = $state<HTMLDivElement | null>(null);

	// Per-hop Z-lift + banking flourish (Web Animations API, cancelled on cleanup).
	$effect(() => {
		if (hopSeq <= 0 || !hullEl || moveMs <= 0) return;
		const lift = warping ? 0 : Math.max(6, size * 0.45);
		const anim = hullEl.animate(
			[
				{ transform: 'translateY(0) rotate(0deg) scale(1)' },
				{
					transform: `translateY(${-lift}px) rotate(-9deg) scale(1.14)`,
					offset: 0.55
				},
				{ transform: 'translateY(0) rotate(0deg) scale(1)' }
			],
			{ duration: moveMs, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)' }
		);
		return () => anim.cancel();
	});
</script>

<div
	class="token"
	class:trapped
	class:active
	class:warping
	data-player-id={playerId}
	data-space={space}
	data-warping={warping ? 'true' : 'false'}
	style:width="{size}px"
	style:height="{size}px"
	style:transform="translate({x}px, {y}px)"
	style:transition="transform {moveMs}ms {warping ? 'cubic-bezier(0.6, 0.02, 0.8, 0.4)' : 'cubic-bezier(0.35, 0.8, 0.35, 1)'}"
>
	<div
		bind:this={hullEl}
		class="hull"
		style:color={color}
		style:filter="drop-shadow(0 5px 6px rgba(0, 0, 0, 0.65)) drop-shadow(0 0 {active || warping ? 7 : 3}px {glow})"
	>
		<HullIcon {hull} class="h-full w-full" />
	</div>
	{#if trapped}
		<div class="orbit-ring" style:border-color={color} aria-hidden="true"></div>
	{/if}
</div>

<style>
	.token {
		position: absolute;
		top: 0;
		left: 0;
		will-change: transform;
		pointer-events: none;
	}

	.hull {
		width: 100%;
		height: 100%;
		will-change: transform;
	}

	.orbit-ring {
		position: absolute;
		inset: -22%;
		border: 1.5px dashed;
		border-radius: 9999px;
		opacity: 0.85;
		animation: orbit-spin 5.5s linear infinite;
	}

	.token.trapped .hull {
		animation: trapped-hover 2.6s ease-in-out infinite;
	}

	.token.warping .hull {
		animation: warp-streak 0.4s ease-in-out infinite alternate;
	}

	@keyframes orbit-spin {
		from {
			transform: rotate(0deg);
		}
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes trapped-hover {
		0%,
		100% {
			transform: translateY(0) rotate(-4deg);
		}
		50% {
			transform: translateY(-8%) rotate(4deg);
		}
	}

	@keyframes warp-streak {
		from {
			transform: scale(1);
			opacity: 1;
		}
		to {
			transform: scale(0.72);
			opacity: 0.75;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.orbit-ring,
		.token.trapped .hull,
		.token.warping .hull {
			animation: none;
		}
	}
</style>
