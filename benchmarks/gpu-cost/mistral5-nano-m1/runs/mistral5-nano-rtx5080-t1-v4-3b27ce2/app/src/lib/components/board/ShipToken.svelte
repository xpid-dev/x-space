<script lang="ts">
	import type { FlightMode } from '$lib/choreography';
	import type { FleetClass } from '$lib/engine/types';
	import { cn } from '$lib/utils';

	interface Props {
		fleet: FleetClass;
		playerId: number;
		label: string;
		position?: number;
		active?: boolean;
		flight?: FlightMode;
		duration?: number;
		reducedMotion?: boolean;
		trapped?: boolean;
		settled?: boolean;
		overlay?: boolean;
		style?: string;
	}

	let {
		fleet,
		playerId,
		label,
		position,
		active = false,
		flight = null,
		duration = 160,
		reducedMotion = false,
		trapped = false,
		settled = true,
		overlay = false,
		style = '',
	}: Props = $props();

	const liveries = ['#4be1ff', '#ffb84d', '#ff5c77', '#8f7bff'];
	const livery = $derived(liveries[playerId % liveries.length] ?? liveries[0]);
</script>

<div
	class={cn(
		'fleet-token',
		active && 'is-active',
		flight && `flight-${flight}`,
		reducedMotion && 'motion-reduced',
		trapped && 'is-trapped',
		overlay && 'overlay',
	)}
	style={`${style};--livery:${livery};--flight-duration:${duration}ms`}
	data-player-id={playerId}
	data-position={position}
	data-settled={settled ? 'true' : 'false'}
	data-flight={flight ?? 'none'}
	data-trapped={trapped ? 'true' : 'false'}
	role="img"
	aria-label={label}
>
	{#if trapped}<span class="horizon-orbit" aria-hidden="true"></span>{/if}
	<svg viewBox="0 0 48 48" aria-hidden="true">
		<defs>
			<linearGradient id={`hull-${playerId}`} x1="0" y1="0" x2="1" y2="1">
				<stop offset="0" stop-color="#f4f8ff" />
				<stop offset="0.45" stop-color="var(--livery)" />
				<stop offset="1" stop-color="#172238" />
			</linearGradient>
		</defs>
		{#if fleet === 'vanguard'}
			<path class="token-engine" d="M20 34 L24 45 L28 34" />
			<path class="token-hull" d="M24 3 L40 38 L24 31 L8 38 Z" fill={`url(#hull-${playerId})`} />
			<path class="token-detail" d="M24 8 L31 31 L24 27 L17 31 Z" />
			<path class="token-detail" d="M8 38 L18 32 M40 38 L30 32" />
		{:else if fleet === 'cassini'}
			<path class="token-engine" d="M18 35 L15 44 M30 35 L33 44" />
			<path class="token-hull" d="M17 17 L31 17 L35 34 L24 40 L13 34 Z" fill={`url(#hull-${playerId})`} />
			<path class="token-dish" d="M8 13 Q24 -1 40 13 Q24 25 8 13 Z" />
			<path class="token-detail" d="M24 13 L24 29 M17 20 L31 20" />
			<circle class="token-core" cx="24" cy="27" r="4" />
		{:else if fleet === 'helios'}
			<path class="token-engine" d="M12 34 L9 45 M36 34 L39 45" />
			<path class="token-hull" d="M20 12 L28 12 L32 36 L24 41 L16 36 Z" fill={`url(#hull-${playerId})`} />
			<path class="token-wing" d="M17 18 L5 29 L8 38 L19 31 M31 18 L43 29 L40 38 L29 31" />
			<path class="token-detail" d="M24 16 L24 34 M18 25 L30 25" />
		{:else}
			<path class="token-engine" d="M17 36 L14 45 M31 36 L34 45" />
			<path class="token-hull" d="M24 4 L39 13 L42 31 L31 41 L17 41 L6 31 L9 13 Z" fill={`url(#hull-${playerId})`} />
			<path class="token-detail" d="M24 10 L32 16 L34 29 L24 35 L14 29 L16 16 Z" />
			<path class="token-wing" d="M9 13 L2 24 L8 34 M39 13 L46 24 L40 34" />
			<circle class="token-core" cx="24" cy="23" r="4" />
		{/if}
	</svg>
</div>

<style>
	.fleet-token {
		width: 22px;
		height: 22px;
		color: var(--livery);
		filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.7));
		transform-style: preserve-3d;
		transition:
			left var(--flight-duration) linear,
			top var(--flight-duration) linear,
			transform var(--flight-duration) ease-out;
		will-change: left, top, transform;
		z-index: 8;
	}
	.fleet-token.overlay {
		position: absolute;
		transform: translate(-50%, -50%);
	}
	.fleet-token svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.horizon-orbit {
		position: absolute;
		inset: -5px;
		border: 1px solid var(--signal-crimson);
		border-radius: 50%;
		opacity: 0.65;
		transform: rotateX(65deg) rotateZ(-18deg);
		pointer-events: none;
	}
	.fleet-token.is-trapped svg {
		animation: trapped-hover 2.4s ease-in-out infinite;
		transform-origin: center;
	}
	.fleet-token.motion-reduced.is-trapped svg {
		animation: none;
		transform: rotate(-12deg) scale(0.84);
	}
	.token-hull,
	.token-wing,
	.token-dish {
		stroke: #e9eefb;
		stroke-width: 1.2;
		stroke-linejoin: round;
	}
	.token-wing,
	.token-dish {
		fill: var(--livery);
		fill-opacity: 0.35;
	}
	.token-detail {
		fill: none;
		stroke: #07101d;
		stroke-width: 1.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.token-engine {
		fill: none;
		stroke: var(--signal-ion);
		stroke-width: 2;
		stroke-linecap: round;
		filter: drop-shadow(0 0 3px var(--signal-ion));
	}
	.token-core {
		fill: #e9eefb;
		stroke: var(--livery);
		stroke-width: 1.5;
	}
	.is-active {
		filter: drop-shadow(0 0 5px var(--livery)) drop-shadow(0 4px 3px rgba(0, 0, 0, 0.8));
	}
	.flight-hop-a,
	.flight-hop-b {
		animation: ship-hop 160ms ease-in-out;
	}
	.flight-hop-b {
		animation-name: ship-hop-bank;
	}
	.flight-warp {
		animation: warp-streak var(--flight-duration) ease-in;
	}
	.flight-capture {
		animation: capture-spiral var(--flight-duration) ease-in;
	}
	.motion-reduced,
	.motion-reduced.flight-hop-a,
	.motion-reduced.flight-hop-b,
	.motion-reduced.flight-warp,
	.motion-reduced.flight-capture {
		animation: none;
		transition-duration: 0ms;
		transform: none;
	}
	.fleet-token.overlay.motion-reduced,
	.fleet-token.overlay.motion-reduced.flight-hop-a,
	.fleet-token.overlay.motion-reduced.flight-hop-b,
	.fleet-token.overlay.motion-reduced.flight-warp,
	.fleet-token.overlay.motion-reduced.flight-capture {
		transform: translate(-50%, -50%);
	}
	@keyframes ship-hop {
		0% { transform: translate(-50%, -50%) translateZ(0) rotate(0deg); }
		45% { transform: translate(-50%, -70%) translateZ(22px) rotate(-8deg); }
		100% { transform: translate(-50%, -50%) translateZ(0) rotate(0deg); }
	}
	@keyframes ship-hop-bank {
		0% { transform: translate(-50%, -50%) translateZ(0) rotate(0deg); }
		45% { transform: translate(-50%, -70%) translateZ(22px) rotate(9deg); }
		100% { transform: translate(-50%, -50%) translateZ(0) rotate(0deg); }
	}
	@keyframes warp-streak {
		0% { transform: translate(-50%, -50%) scale(1) rotate(0deg); opacity: 1; }
		45% { transform: translate(-50%, -50%) scale(0.35) rotate(160deg); opacity: 0.7; }
		100% { transform: translate(-50%, -50%) scale(1) rotate(360deg); opacity: 1; }
	}
	@keyframes capture-spiral {
		0% { transform: translate(-50%, -50%) scale(1) rotate(0deg); opacity: 1; }
		100% { transform: translate(-50%, -50%) scale(0.55) rotate(420deg); opacity: 0.75; }
	}
	@keyframes trapped-hover {
		0%, 100% { transform: translateY(0) rotate(-12deg) scale(0.84); }
		50% { transform: translateY(-2px) rotate(-8deg) scale(0.88); }
	}
</style>
