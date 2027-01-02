<script lang="ts">
	import type { Player } from '$lib/engine/types';
	import HullMark from './HullMark.svelte';

	let {
		player,
		pos,
		size,
		x,
		y,
		hopMs,
		hopTick,
		flying = false,
		active = false,
		enhanced = false,
		warping = false,
		captured = false,
	}: {
		player: Player;
		pos: number;
		size: number;
		x: number;
		y: number;
		hopMs: number;
		hopTick: number;
		flying?: boolean;
		active?: boolean;
		/** M5 Enhanced Visuals: ion wake + arrival ring flourishes. */
		enhanced?: boolean;
		warping?: boolean;
		captured?: boolean;
	} = $props();

	let bodyEl = $state<HTMLElement | null>(null);
	let wakeEl = $state<HTMLElement | null>(null);
	let ringEl = $state<HTMLElement | null>(null);
	let lastTick = -1;
	let wasFlying = false;

	// Per-hop lift/bank/settle pulse via the Web Animations API.
	$effect(() => {
		const el = bodyEl;
		if (!el) return;
		if (hopTick === lastTick) return;
		lastTick = hopTick;
		if (hopMs <= 0 || !flying) return;
		el.animate(
			[
				{ transform: 'translateY(0) scale(1) rotate(0deg)', boxShadow: '0 2px 4px rgba(0,0,0,0.5)' },
				{
					transform: `translateY(${Math.round(size * 0.28)}px) scale(1.18) rotate(4deg)`,
					boxShadow: `0 ${Math.round(size * 0.5)}px ${Math.round(size * 0.6)}px rgba(0,0,0,0.6)`,
					offset: 0.5,
				},
				{ transform: 'translateY(0) scale(1) rotate(0deg)', boxShadow: '0 2px 4px rgba(0,0,0,0.5)' },
			],
			{ duration: hopMs, easing: 'cubic-bezier(0.32, 0.72, 0.35, 1)' },
		);
		// M5: luminous ion-thruster wake pulse rides each hop.
		if (enhanced && wakeEl) {
			wakeEl.animate(
				[
					{ transform: 'translate(-50%, 0) scale(1.35)', opacity: 0.9 },
					{ transform: 'translate(-50%, 0) scale(0.55)', opacity: 0 },
				],
				{ duration: Math.round(hopMs * 1.35), easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
			);
		}
	});

	// M5: arrival shockwave ring when the flight settles.
	$effect(() => {
		if (wasFlying && !flying && enhanced && ringEl && hopMs > 0) {
			ringEl.animate(
				[
					{ transform: 'translate(-50%, -50%) scale(0.35)', opacity: 0.95 },
					{ transform: 'translate(-50%, -50%) scale(1.65)', opacity: 0 },
				],
				{ duration: 480, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
			);
		}
		wasFlying = flying;
	});
</script>

<div
	class="ship"
	class:ship-active={active}
	class:ship-enhanced={enhanced}
	class:ship-warping={warping}
	class:ship-captured={captured}
	class:ship-flying={flying}
	data-player={player.id}
	data-pos={pos}
	data-hull={player.hull}
	style="width: {size}px; height: {size}px; transform: translate3d({x}px, {y}px, 0); transition-duration: {hopMs}ms;"
>
	<span class="ship-wake" aria-hidden="true" bind:this={wakeEl} style="--livery: {player.livery}"></span>
	<span class="ship-glow" aria-hidden="true" style="--livery: {player.livery}"></span>
	<span class="ship-body" bind:this={bodyEl}>
		<HullMark hull={player.hull} livery={player.livery} {size} />
	</span>
	<span class="ship-ring" aria-hidden="true" bind:this={ringEl} style="--livery: {player.livery}"></span>
</div>

<style>
	.ship {
		position: absolute;
		top: 0;
		left: 0;
		transition-property: transform;
		transition-timing-function: cubic-bezier(0.32, 0.72, 0.35, 1);
		will-change: transform;
		pointer-events: none;
		z-index: 20;
	}

	.ship-body {
		display: block;
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.55));
	}

	.ship-glow {
		position: absolute;
		inset: -15%;
		border-radius: 50%;
		background: radial-gradient(circle, color-mix(in srgb, var(--livery) 45%, transparent), transparent 70%);
		opacity: 0;
		transition: opacity 240ms ease;
	}

	/* M5 Enhanced: ion-thruster wake (pulsed per hop via WAAPI) and the
	   arrival shockwave ring — both gated on .ship-enhanced. */
	.ship-wake {
		position: absolute;
		left: 50%;
		top: 55%;
		width: 52%;
		height: 95%;
		transform: translate(-50%, 0);
		border-radius: 50%;
		background: radial-gradient(
			ellipse at 50% 0%,
			color-mix(in srgb, var(--livery) 70%, transparent),
			transparent 72%
		);
		filter: blur(2px);
		opacity: 0;
		pointer-events: none;
	}

	.ship-ring {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 150%;
		height: 150%;
		transform: translate(-50%, -50%) scale(0.35);
		border-radius: 50%;
		border: 2px solid color-mix(in srgb, var(--livery) 75%, transparent);
		opacity: 0;
		pointer-events: none;
	}

	.ship-enhanced.ship-flying .ship-wake {
		opacity: 0.85;
	}

	.ship-enhanced.ship-warping .ship-glow {
		opacity: 1;
	}

	.ship-active .ship-glow {
		opacity: 1;
		animation: ship-pulse 1.6s ease-in-out infinite;
	}

	.ship-flying .ship-glow {
		opacity: 0.9;
	}

	.ship-warping {
		animation: ship-warp 420ms ease-in both;
	}

	.ship-captured .ship-body {
		animation: ship-spiral 800ms ease-in-out infinite;
	}

	@keyframes ship-pulse {
		0%,
		100% {
			transform: scale(1);
			opacity: 0.75;
		}
		50% {
			transform: scale(1.25);
			opacity: 1;
		}
	}

	@keyframes ship-warp {
		0% {
			scale: 1;
			filter: blur(0) brightness(1);
			opacity: 1;
		}
		45% {
			scale: 0.35 1.6;
			filter: blur(2.5px) brightness(2.2);
			opacity: 0.85;
		}
		100% {
			scale: 1;
			filter: blur(0) brightness(1);
			opacity: 1;
		}
	}

	@keyframes ship-spiral {
		0% {
			transform: rotate(0deg) scale(1);
		}
		50% {
			transform: rotate(180deg) scale(0.82);
		}
		100% {
			transform: rotate(360deg) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ship {
			transition: none;
		}
		.ship-active .ship-glow,
		.ship-warping,
		.ship-captured .ship-body {
			animation: none;
		}
		.ship-enhanced.ship-flying .ship-wake {
			opacity: 0;
		}
	}
</style>
