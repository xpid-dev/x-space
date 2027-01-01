<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	let { hull, color, name, active = false, hopping = false }: {
		hull: HullId;
		color: string;
		name: string;
		active?: boolean;
		hopping?: boolean;
	} = $props();
</script>

<span
	class="ship-token"
	class:active
	class:hopping
	style="--livery: {color}"
	data-hull={hull}
	role="img"
	aria-label="{name} ship token"
	title={name}
>
	<svg viewBox="0 0 32 32" aria-hidden="true">
		{#if hull === 'vanguard'}
			<!-- delta-wing interceptor -->
			<path d="M16 3 L24 26 L19 22 L16 24 L13 22 L8 26 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1" />
			<circle cx="16" cy="14" r="2.4" fill="#060a13" />
		{:else if hull === 'cassini'}
			<!-- dish-array probe -->
			<circle cx="16" cy="12" r="7" fill="none" stroke="var(--livery)" stroke-width="2.4" />
			<path d="M16 12 L16 19 L11 27 M16 19 L21 27" stroke="var(--livery)" stroke-width="2" fill="none" />
			<circle cx="16" cy="12" r="2" fill="var(--livery)" />
		{:else if hull === 'helios'}
			<!-- twin-nacelle solar clipper -->
			<path d="M16 4 L20 16 L16 28 L12 16 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1" />
			<path d="M6 12 L11 16 L6 20 M26 12 L21 16 L26 20" stroke="var(--livery)" stroke-width="2.2" fill="none" />
			<circle cx="16" cy="16" r="2.6" fill="#060a13" />
		{:else}
			<!-- armored hexagonal cruiser -->
			<path d="M16 3 L27 10 L27 22 L16 29 L5 22 L5 10 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1" />
			<path d="M16 8 L23 12 L23 20 L16 24 L9 20 L9 12 Z" fill="#060a13" opacity="0.55" />
			<circle cx="16" cy="16" r="2.4" fill="var(--livery)" />
		{/if}
	</svg>
</span>

<style>
	.ship-token {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
	}
	.ship-token svg { width: 100%; height: 100%; }
	.ship-token.active svg { filter: drop-shadow(0 0 6px var(--livery)); }
	.ship-token.hopping { animation: hop 0.18s ease-out; }
	@keyframes hop {
		0% { transform: translateY(0) scale(1); }
		45% { transform: translateY(-6px) scale(1.12) rotate(-3deg); }
		100% { transform: translateY(0) scale(1); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.hopping { animation: none; }
	}
</style>
