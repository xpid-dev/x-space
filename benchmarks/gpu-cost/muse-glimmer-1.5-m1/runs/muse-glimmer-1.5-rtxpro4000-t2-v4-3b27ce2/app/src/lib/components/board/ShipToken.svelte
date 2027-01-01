<script lang="ts">
	import type { HullId } from "$lib/engine/types.js";

	let {
		hull,
		color,
		playerId,
		position,
		active = false,
		hopping = false,
		arriving = false,
		bare = false,
	}: {
		hull: HullId;
		color: string;
		playerId: number;
		position: number;
		active?: boolean;
		hopping?: boolean;
		arriving?: boolean;
		bare?: boolean;
	} = $props();
</script>

<div
	class="ship-token"
	class:active
	class:hopping
	class:arriving
	role={bare ? undefined : "img"}
	data-testid={bare ? undefined : "ship-token"}
	data-player={bare ? undefined : playerId}
	data-space={bare ? undefined : position}
	style="--livery: {color}"
	title={bare ? undefined : hull}
	aria-label={bare ? undefined : `${hull} ship at space ${position}`}
>
	<svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
		{#if hull === "vanguard"}
			<path d="M16 3 L22 24 L16 20 L10 24 Z" fill="currentColor" stroke="var(--background)" stroke-width="1" />
			<path d="M16 8 L18 20 L14 20 Z" fill="var(--background)" opacity="0.55" />
		{:else if hull === "cassini"}
			<circle cx="16" cy="11" r="6" fill="none" stroke="currentColor" stroke-width="2" />
			<path d="M16 5 L16 2 M16 17 L16 22" stroke="currentColor" stroke-width="2" />
			<path d="M16 22 L13 29 L16 26 L19 29 Z" fill="currentColor" />
		{:else if hull === "helios"}
			<rect x="13" y="6" width="6" height="12" rx="2" fill="currentColor" />
			<path d="M13 10 L5 14 L13 14 M19 10 L27 14 L19 14" stroke="currentColor" stroke-width="2.4" fill="none" />
			<circle cx="16" cy="21" r="2.4" fill="currentColor" />
		{:else}
			<path d="M16 3 L25 10 L22 24 L16 29 L10 24 L7 10 Z" fill="currentColor" stroke="var(--background)" stroke-width="1" />
			<circle cx="16" cy="15" r="3.4" fill="var(--background)" opacity="0.6" />
			<circle cx="16" cy="15" r="1.6" fill="currentColor" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		color: var(--livery);
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 14px;
		min-height: 14px;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token svg {
		width: 100%;
		height: 100%;
	}
	.ship-token.active {
		filter: drop-shadow(0 0 5px var(--livery)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token.hopping {
		animation: hop 160ms ease-in-out;
	}
	.ship-token.arriving {
		animation: arrival-pulse 200ms ease-out;
	}
	/* Z-lift (translateZ against the dock-cell perspective) + banking toward
	   the heading, then a tactile landing squash. */
	@keyframes hop {
		0% {
			transform: translateY(0) translateZ(0) scale(1) rotate(0deg);
			filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
		}
		45% {
			transform: translateY(-7px) translateZ(16px) scale(1.14) rotate(-5deg);
			filter: drop-shadow(0 9px 6px rgba(0, 0, 0, 0.6));
		}
		78% {
			transform: translateY(0) translateZ(0) scale(1.06) rotate(2deg);
			filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.7));
		}
		100% {
			transform: translateY(0) translateZ(0) scale(1) rotate(0deg);
			filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
		}
	}
	@keyframes arrival-pulse {
		0% { transform: scale(1); }
		45% { transform: scale(1.2); filter: drop-shadow(0 0 8px var(--livery)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7)); }
		100% { transform: scale(1); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.hopping,
		.ship-token.arriving { animation: none; }
	}
</style>
