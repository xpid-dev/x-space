<script lang="ts">
	import { hullFor } from './fleet';

	let { playerId, hopping = false }: { playerId: number; hopping?: boolean } = $props();
	const hull = $derived(hullFor(playerId));
</script>

<span
	class="ship-token flex items-center justify-center {hopping ? 'ship-hop' : ''}"
	style="color: {hull.color}"
	aria-label="{hull.name} ship"
	role="img"
>
	{#if hull.name === 'Vanguard'}
		<svg viewBox="0 0 32 32" class="h-full w-full" aria-hidden="true">
			<path d="M16 3 L22 22 L16 18 L10 22 Z" fill="currentColor" />
			<path d="M16 8 L18.5 19 L16 17 L13.5 19 Z" fill="var(--background)" opacity="0.55" />
			<rect x="14.6" y="22" width="2.8" height="5" rx="1" fill="currentColor" opacity="0.85" />
		</svg>
	{:else if hull.name === 'Cassini'}
		<svg viewBox="0 0 32 32" class="h-full w-full" aria-hidden="true">
			<circle cx="16" cy="15" r="4" fill="currentColor" />
			<path d="M16 11 L16 5 M16 5 L11 9 M16 5 L21 9" stroke="currentColor" stroke-width="1.6" />
			<path d="M8 21 A9 9 0 0 1 24 21 L21 21 A6 6 0 0 0 11 21 Z" fill="currentColor" opacity="0.9" />
			<rect x="15" y="19" width="2" height="7" fill="currentColor" />
		</svg>
	{:else if hull.name === 'Helios'}
		<svg viewBox="0 0 32 32" class="h-full w-full" aria-hidden="true">
			<path d="M16 5 L19 20 L16 17 L13 20 Z" fill="currentColor" />
			<rect x="5" y="12" width="7" height="3" rx="1.5" fill="currentColor" opacity="0.9" />
			<rect x="20" y="12" width="7" height="3" rx="1.5" fill="currentColor" opacity="0.9" />
			<rect x="14.6" y="20" width="2.8" height="6" rx="1" fill="currentColor" opacity="0.85" />
		</svg>
	{:else}
		<svg viewBox="0 0 32 32" class="h-full w-full" aria-hidden="true">
			<path d="M16 4 L25 11 L25 21 L16 28 L7 21 L7 11 Z" fill="currentColor" />
			<path d="M16 9 L21 13 L21 19 L16 23 L11 19 L11 13 Z" fill="var(--background)" opacity="0.45" />
			<circle cx="16" cy="16" r="2.4" fill="currentColor" />
		</svg>
	{/if}
</span>

<style>
	.ship-token {
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
	}
	.ship-hop {
		animation: ship-hop 190ms ease-out;
		transform-style: preserve-3d;
	}
	@keyframes ship-hop {
		0% {
			transform: translateY(0) scale(1);
			filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.5));
		}
		45% {
			transform: translateY(-45%) scale(1.15) rotate(-4deg);
			filter: drop-shadow(0 7px 6px rgba(0, 0, 0, 0.55));
		}
		100% {
			transform: translateY(0) scale(1);
			filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.65));
		}
	}
</style>
