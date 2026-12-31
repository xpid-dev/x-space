<script lang="ts">
	import type { HullClass } from '$lib/engine/types';
	import { CAPTURE_MS, STEP_MS, WARP_MS } from '$lib/components/game/choreography';

	interface Props {
		playerId: number;
		hull: HullClass;
		livery: string;
		callsign: string;
		position: number;
		settled: boolean;
		hopping?: boolean;
		warping?: boolean;
		captured?: boolean;
		captureAnimating?: boolean;
		hopSerial?: number;
		compact?: boolean;
	}

	let {
		playerId,
		hull,
		livery,
		callsign,
		position,
		settled,
		hopping = false,
		warping = false,
		captured = false,
		captureAnimating = false,
		hopSerial = 0,
		compact = false,
	}: Props = $props();
</script>

<div
	class="ship-token"
	class:compact
	class:hopping
	class:warping
	class:captured
	class:capture-animating={captureAnimating}
	style="--livery: {livery}; --warp-duration: {WARP_MS}ms; --capture-duration: {CAPTURE_MS}ms; --step-duration: {STEP_MS}ms;"
	data-player-id={playerId}
	data-position={position}
	data-settled={settled ? 'true' : 'false'}
	data-warping={warping ? 'true' : 'false'}
	data-captured={captured ? 'true' : 'false'}
	data-hull={hull}
	role="img"
	aria-label="{callsign} at sector {position}"
	title={callsign}
>
	{#key hopSerial}
		<div
			class="ship-art"
			class:hopping={hopping && !warping}
			class:warping
			class:trapped={captured && !captureAnimating && !hopping}
		>
			<svg viewBox="0 0 64 48" aria-hidden="true">
				<g class="engine-glow">
					<path d="M7 20 L1 24 L7 28" />
					<path d="M7 32 L2 36 L8 38" />
				</g>
				{#if hull === 'vanguard'}
					<path class="hull" d="M10 24 L29 7 L59 24 L29 41 Z" />
					<path class="panel" d="M29 7 L37 24 L29 41 L21 24 Z" />
					<path class="accent-line" d="M17 24 L29 14 L51 24 L29 34 Z" />
					<circle class="cockpit" cx="34" cy="24" r="4" />
				{:else if hull === 'cassini'}
					<path class="hull" d="M19 17 L43 17 L49 29 L40 39 L20 37 L14 27 Z" />
					<ellipse class="panel" cx="31" cy="20" rx="15" ry="8" />
					<path class="accent-line" d="M31 12 L31 3 M22 5 L40 5 M18 33 L9 42 M43 33 L53 42" />
					<circle class="cockpit" cx="31" cy="20" r="4" />
					<path class="panel" d="M20 29 L12 25 L8 31 L18 36 Z" />
				{:else if hull === 'helios'}
					<path class="hull" d="M25 12 L39 12 L45 24 L39 36 L25 36 L19 24 Z" />
					<path class="panel" d="M8 15 L20 18 L20 30 L8 33 L3 24 Z" />
					<path class="panel" d="M56 15 L44 18 L44 30 L56 33 L61 24 Z" />
					<path class="accent-line" d="M25 17 L39 17 M25 31 L39 31 M20 24 L44 24" />
					<circle class="cockpit" cx="32" cy="24" r="4" />
				{:else}
					<path class="hull" d="M18 10 L46 10 L58 24 L46 38 L18 38 L6 24 Z" />
					<path class="panel" d="M23 15 L41 15 L49 24 L41 33 L23 33 L15 24 Z" />
					<path class="accent-line" d="M18 10 L23 15 M46 10 L41 15 M18 38 L23 33 M46 38 L41 33" />
					<circle class="cockpit" cx="32" cy="24" r="5" />
					<path class="panel" d="M6 20 L14 20 L14 28 L6 28 Z M58 20 L50 20 L50 28 L58 28 Z" />
				{/if}
			</svg>
		</div>
	{/key}
</div>

<style>
	.ship-token {
		width: 24px;
		height: 20px;
		perspective: 90px;
		transform-origin: center;
		transform-style: preserve-3d;
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
	}
	.ship-token.capture-animating {
		animation: capture-spiral var(--capture-duration) ease-in-out;
	}
	.ship-token.compact {
		width: 38px;
		height: 32px;
	}
	.ship-art {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transform-origin: center;
	}
	.ship-art.hopping {
		animation: ship-hop var(--step-duration) cubic-bezier(0.2, 0.75, 0.25, 1);
	}
	.ship-art.warping {
		animation: warp-streak var(--warp-duration) cubic-bezier(0.4, 0, 0.2, 1);
	}
	.ship-art.trapped {
		animation: orbital-hover 2400ms ease-in-out infinite;
	}
	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.hull {
		fill: var(--livery);
		stroke: #e9eefb;
		stroke-width: 1.2;
		stroke-linejoin: round;
	}
	.panel {
		fill: color-mix(in srgb, var(--livery) 45%, #111b2f);
		stroke: var(--livery);
		stroke-width: 1;
	}
	.accent-line {
		fill: none;
		stroke: #e9eefb;
		stroke-width: 1.2;
		stroke-linecap: round;
	}
	.cockpit {
		fill: #060a13;
		stroke: #e9eefb;
		stroke-width: 1;
	}
	.engine-glow path {
		fill: none;
		stroke: var(--livery);
		stroke-width: 2;
		stroke-linecap: round;
		opacity: 0.8;
	}
	@keyframes warp-streak {
		0% { transform: translateZ(0) scale(1) rotateY(0); }
		45% { transform: translateZ(34px) scale(0.55) rotateY(80deg); }
		100% { transform: translateZ(0) scale(1) rotateY(0); }
	}
	@keyframes capture-spiral {
		0% { transform: translateZ(0) scale(1) rotate(0); }
		55% { transform: translateZ(-12px) scale(0.6) rotate(190deg); }
		100% { transform: translateZ(0) scale(1) rotate(360deg); }
	}
	@keyframes orbital-hover {
		0%, 100% { transform: translateZ(3px) translateY(-2px) rotate(-12deg); }
		50% { transform: translateZ(7px) translateY(-4px) rotate(-8deg); }
	}
	@keyframes ship-hop {
		0% {
			transform: translateZ(0) translateY(0) rotateX(0) rotateY(0);
		}
		45% {
			transform: translateZ(22px) translateY(-5px) rotateX(-18deg) rotateY(12deg);
		}
		100% {
			transform: translateZ(0) translateY(0) rotateX(0) rotateY(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.capture-animating,
		.ship-art.hopping,
		.ship-art.warping,
		.ship-art.trapped {
			animation: none;
			transform: none;
		}
	}
</style>
