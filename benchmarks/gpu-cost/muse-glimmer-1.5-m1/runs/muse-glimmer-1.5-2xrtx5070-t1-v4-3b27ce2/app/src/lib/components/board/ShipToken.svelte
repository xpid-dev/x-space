<script lang="ts">
	import type { HullClass } from "$lib/engine/types";

	let {
		hull,
		livery,
		active = false,
		trapped = false,
		playerIndex,
		position,
		flying = false,
	}: {
		hull: HullClass;
		livery: string;
		active?: boolean;
		trapped?: boolean;
		playerIndex: number;
		position: number;
		flying?: boolean;
	} = $props();
</script>

<span
	class="ship-token"
	class:active
	class:trapped
	class:flying
	data-player-index={playerIndex}
	data-position={position}
	style="--livery: {livery}"
	aria-label="{hull} ship"
	role="img"
>
	{#if hull === "Vanguard"}
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<path d="M16 2 L24 26 L16 21 L8 26 Z" fill="currentColor" />
			<path d="M16 8 L19 20 L16 18 L13 20 Z" fill="#e9eefb" opacity="0.85" />
		</svg>
	{:else if hull === "Cassini"}
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<circle cx="16" cy="14" r="8" fill="none" stroke="currentColor" stroke-width="2.5" />
			<circle cx="16" cy="14" r="2.5" fill="currentColor" />
			<path d="M16 22 L16 29 M10 29 L16 24 L22 29" stroke="currentColor" stroke-width="2.5" fill="none" />
		</svg>
	{:else if hull === "Helios"}
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<rect x="4" y="12" width="7" height="8" rx="1.5" fill="currentColor" />
			<rect x="21" y="12" width="7" height="8" rx="1.5" fill="currentColor" />
			<path d="M11 16 L21 16 M16 8 L16 24" stroke="currentColor" stroke-width="3" />
			<circle cx="16" cy="16" r="3.5" fill="#e9eefb" />
		</svg>
	{:else}
		<svg viewBox="0 0 32 32" aria-hidden="true">
			<polygon points="16,2 28,10 28,22 16,30 4,22 4,10" fill="currentColor" />
			<polygon points="16,8 23,12 23,20 16,24 9,20 9,12" fill="#060a13" opacity="0.55" />
			<circle cx="16" cy="16" r="3" fill="#e9eefb" />
		</svg>
	{/if}
</span>

<style>
	.ship-token {
		position: relative;
		transform-style: preserve-3d;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		color: var(--livery);
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
	}
	.ship-token svg {
		width: 82%;
		height: 82%;
	}
	.ship-token.active {
		filter: drop-shadow(0 0 6px var(--livery)) drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
	}
	.ship-token.trapped {
		transform: rotate(-14deg);
		opacity: 0.85;
	}
	/* 3D hop: the token remounts on each stepped tile, so this mount
	   animation replays per hop -- Z-lift + bank, expanding drop shadow,
	   ion thruster trail, and a landing pulse as it settles. */
	.ship-token.flying {
		animation: ship-hop 190ms ease-in-out;
	}
	.ship-token.flying::after {
		content: "";
		position: absolute;
		left: 50%;
		bottom: -18%;
		width: 70%;
		height: 45%;
		background: radial-gradient(ellipse at center, var(--signal-ion) 0%, transparent 70%);
		transform: translateX(-50%);
		opacity: 0;
		animation: thruster-trail 190ms ease-out;
		pointer-events: none;
	}
	@keyframes ship-hop {
		0% {
			transform: translateZ(0) rotateZ(0deg) scale(1);
			filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
		}
		35% {
			transform: translateZ(16px) rotateZ(-10deg) scale(1.12);
			filter: drop-shadow(0 12px 10px rgba(0, 0, 0, 0.75));
		}
		70% {
			transform: translateZ(8px) rotateZ(5deg) scale(1.05);
			filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.7));
		}
		90% {
			transform: translateZ(0) rotateZ(0deg) scale(1.08);
			filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
		}
		100% {
			transform: translateZ(0) rotateZ(0deg) scale(1);
			filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
		}
	}
	@keyframes thruster-trail {
		0% {
			opacity: 0;
			scale: 0.6;
		}
		35% {
			opacity: 0.9;
			scale: 1.25;
		}
		100% {
			opacity: 0;
			scale: 1.6;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.flying,
		.ship-token.flying::after {
			animation: none;
		}
		.ship-token.flying::after {
			display: none;
		}
	}
</style>
