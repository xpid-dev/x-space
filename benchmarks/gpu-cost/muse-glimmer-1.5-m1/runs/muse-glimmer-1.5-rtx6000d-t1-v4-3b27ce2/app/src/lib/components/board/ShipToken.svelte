<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	let {
		hull,
		color,
		id,
		name,
		position,
		trapped = false,
		active = false,
	}: {
		hull: HullId;
		color: string;
		id: number;
		name: string;
		position: number;
		trapped?: boolean;
		active?: boolean;
	} = $props();
</script>

<span
	class="ship-token-wrap"
	data-player={id}
	data-name={name}
	data-position={position}
	data-in-black-hole={trapped}
	data-active={active}
	title={name}
>
	{#key position}
		<span class="ship-token hop" style="color: {color}" role="img" aria-label="{name} at sector {position}">
			<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
				{#if hull === 'vanguard'}
					<path d="M16 3 L21 22 L16 18 L11 22 Z" fill="currentColor" />
					<path d="M16 3 L19 14 L13 14 Z" fill="#e9eefb" opacity="0.85" />
				{:else if hull === 'cassini'}
					<circle cx="16" cy="13" r="5" stroke="currentColor" stroke-width="2" />
					<path d="M16 18 L16 27 M12 27 H20" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
					<path d="M11 13 A5 5 0 0 1 21 13" stroke="#e9eefb" stroke-width="1.4" />
				{:else if hull === 'helios'}
					<path d="M16 4 L20 20 L16 17 L12 20 Z" fill="currentColor" />
					<path d="M7 10 L11 12 M25 10 L21 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
					<circle cx="16" cy="24" r="2" fill="#ffb84d" />
				{:else}
					<path d="M16 4 L27 11 L27 22 L16 29 L5 22 L5 11 Z" fill="currentColor" opacity="0.9" />
					<path d="M16 9 L22 13 L22 20 L16 24 L10 20 L10 13 Z" fill="#0a101d" />
					<circle cx="16" cy="16.5" r="2.4" fill="#4be1ff" />
				{/if}
			</svg>
		</span>
	{/key}
</span>

<style>
	.ship-token-wrap {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
	}
	.ship-token {
		display: block;
		width: 100%;
		height: 100%;
		max-width: 44px;
		max-height: 44px;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	/* The SVG has no width/height attributes, so without explicit sizing it
	   falls back to an intrinsic square that escapes the token's cell
	   (44px in a 3–35px dock cell) and clips at the tile edge. */
	.ship-token svg {
		display: block;
		width: 100%;
		height: 100%;
	}
	.hop {
		animation: ship-hop 200ms ease-out;
	}
	@keyframes ship-hop {
		0% {
			transform: translateY(-6px) scale(1.12);
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.hop {
			animation: none;
		}
	}
</style>
