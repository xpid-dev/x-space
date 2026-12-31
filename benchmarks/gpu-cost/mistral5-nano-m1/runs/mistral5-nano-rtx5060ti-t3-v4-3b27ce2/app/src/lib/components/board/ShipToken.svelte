<script lang="ts">
	import type { Player } from '$lib/engine/types';

	let {
		player,
		position,
		active = false,
		trapped = false,
		motionPhase = undefined,
		compact = false,
		hidden = false,
		testId,
	}: {
		player: Player;
		position: number;
		active?: boolean;
		trapped?: boolean;
		motionPhase?: string;
		compact?: boolean;
		hidden?: boolean;
		testId?: string;
	} = $props();
</script>

<div
	class="ship-token"
	class:active
	class:trapped
	class:compact
	class:warping={motionPhase === 'warp'}
	class:capturing={motionPhase === 'capture'}
	class:flying={motionPhase === 'fly'}
	style={`--livery: ${player.livery}`}
	data-testid={testId ?? `ship-${player.id}`}
	data-player-id={player.id}
	hidden={hidden}
	data-space-index={position}
	title={player.callsign}
>
	<svg viewBox="0 0 48 48" role="img" aria-label={`${player.callsign} ${player.hull} hull`}>
		<path class="engine-glow" d="M20 39 L24 47 L28 39 Z" />
		{#if player.hull === 'vanguard'}
			<path class="hull-main" d="M24 3 L31 17 L45 38 L29 32 L24 44 L19 32 L3 38 L17 17 Z" />
			<path class="hull-panel" d="M24 8 L28 22 L24 34 L20 22 Z" />
			<path class="hull-line" d="M8 35 L19 25 M40 35 L29 25" />
		{:else if player.hull === 'cassini'}
			<path class="hull-main" d="M20 15 L28 15 L32 37 L24 44 L16 37 Z" />
			<path class="hull-panel" d="M9 12 Q24 -2 39 12 Q24 23 9 12 Z" />
			<path class="hull-line" d="M24 4 L24 15 M12 12 L36 12 M17 20 L12 35 M31 20 L36 35" />
			<path class="hull-panel" d="M12 32 L5 39 L18 38 Z M36 32 L43 39 L30 38 Z" />
		{:else if player.hull === 'helios'}
			<path class="hull-main" d="M20 8 L28 8 L31 39 L24 45 L17 39 Z" />
			<path class="hull-panel" d="M14 12 L8 17 L10 39 L17 35 Z M34 12 L40 17 L38 39 L31 35 Z" />
			<path class="hull-line" d="M24 12 L24 36 M11 20 L15 20 M33 20 L37 20" />
		{:else}
			<path class="hull-main" d="M24 3 L41 13 L45 31 L33 43 L15 43 L3 31 L7 13 Z" />
			<path class="hull-panel" d="M24 8 L35 15 L37 29 L29 37 L19 37 L11 29 L13 15 Z" />
			<path class="hull-line" d="M7 14 L17 20 M41 14 L31 20 M15 39 L20 29 M33 39 L28 29" />
		{/if}
		<path class="cockpit" d="M21 17 L27 17 L29 24 L24 28 L19 24 Z" />
	</svg>
	<span class="sr-only">{player.callsign}</span>
</div>

<style>
	.ship-token {
		position: relative;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		color: var(--livery);
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
		transform: translateZ(0);
		transition: filter 160ms ease;
	}

	.ship-token[hidden] {
		display: none;
	}

	.ship-token svg {
		width: 100%;
		height: 100%;
		overflow: visible;
	}

	.hull-main {
		fill: var(--livery);
		stroke: rgb(233 238 251 / 75%);
		stroke-width: 1.2;
		stroke-linejoin: round;
	}

	.hull-panel {
		fill: color-mix(in srgb, var(--livery) 58%, #111b2f);
		stroke: rgb(233 238 251 / 45%);
		stroke-width: 1;
		stroke-linejoin: round;
	}

	.hull-line {
		fill: none;
		stroke: rgb(6 10 19 / 75%);
		stroke-width: 1.4;
		stroke-linecap: round;
	}

	.cockpit {
		fill: #d9f8ff;
		stroke: var(--signal-ion);
		stroke-width: 0.8;
	}

	.engine-glow {
		fill: var(--signal-ion);
		opacity: 0.8;
	}

	.active {
		filter: drop-shadow(0 0 5px var(--livery)) drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
	}

	.compact {
		width: 24px;
		height: 24px;
	}

	.trapped {
		animation: orbital-hover 2.4s ease-in-out infinite;
	}

	.warping {
		animation: warp-streak 750ms ease-in both;
	}

	.capturing {
		animation: capture-spiral 750ms ease-in both;
	}

	.flying {
		animation: ship-hop 160ms ease-out both;
	}

	@keyframes orbital-hover {
		0%, 100% { transform: translateY(0) rotate(-8deg); }
		50% { transform: translateY(-3px) rotate(8deg); }
	}

	@keyframes warp-streak {
		0% { transform: scale(1) rotate(0); opacity: 1; }
		45% { transform: scale(0.35) rotate(180deg); opacity: 0.4; }
		100% { transform: scale(1.25) rotate(360deg); opacity: 1; }
	}

	@keyframes capture-spiral {
		0% { transform: scale(1) rotate(0); }
		100% { transform: scale(0.55) rotate(540deg); }
	}

	@keyframes ship-hop {
		0% { transform: translateZ(0) rotateX(0) rotateZ(0); }
		45% { transform: translateZ(18px) rotateX(18deg) rotateZ(-12deg); }
		100% { transform: translateZ(0) rotateX(0) rotateZ(0); }
	}

	@media (prefers-reduced-motion: reduce) {
		.ship-token,
		.trapped,
		.warping,
		.capturing,
		.flying {
			animation: none !important;
			transition: none !important;
		}
	}
</style>
