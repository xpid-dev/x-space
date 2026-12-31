<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg class="celestial-icon" viewBox="0 0 48 48" aria-hidden="true">
	<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
		{#if space.kind === 'corner' && space.corner === 'earth'}
			<circle cx="24" cy="24" r="10" />
			<path d="M8 25 C13 12 35 10 41 22 M7 29 C18 40 36 37 42 27" />
			<path d="M17 19 L21 22 L18 27 L25 30 M29 16 L32 21 L38 22" />
			<circle cx="39" cy="10" r="2" />
		{:else if space.kind === 'corner' && (space.corner === 'wormhole-alpha' || space.corner === 'wormhole-beta')}
			<ellipse cx="24" cy="24" rx="18" ry="8" transform="rotate(-28 24 24)" />
			<ellipse cx="24" cy="24" rx="12" ry="5" transform="rotate(32 24 24)" />
			<path d="M12 17 C20 8 37 13 37 24 C37 34 20 40 12 31 C5 23 17 15 25 18 C32 21 28 29 22 28" />
			<circle cx="24" cy="24" r="2" />
		{:else if space.kind === 'corner' && space.corner === 'black-hole'}
			<circle cx="24" cy="24" r="7" fill="currentColor" fill-opacity="0.18" />
			<ellipse cx="24" cy="24" rx="20" ry="6" transform="rotate(-18 24 24)" />
			<path d="M5 29 C15 37 35 35 43 20 M11 13 C21 5 36 9 41 17" />
			<path d="M24 4 L24 9 M24 39 L24 44 M4 24 L9 24 M39 24 L44 24" />
		{:else if space.kind === 'galaxy'}
			<path d="M24 24 C17 17 20 9 29 10 C41 12 42 28 32 36 C20 45 5 34 8 21 C10 12 20 6 29 8" />
			<path d="M24 24 C30 28 28 34 22 34 C14 34 12 25 18 20 C25 14 35 18 35 25" />
			<circle cx="24" cy="24" r="2" fill="currentColor" />
			<path d="M7 8 L9 12 M40 38 L43 42 M39 7 L37 11" />
		{:else if space.kind === 'card' && space.deck === 'anomaly'}
			<path d="M24 5 L29 18 L42 24 L29 29 L24 43 L19 29 L6 24 L19 18 Z" />
			<path d="M24 12 L24 36 M12 24 L36 24" />
			<circle cx="24" cy="24" r="4" />
		{:else if space.kind === 'card'}
			<path d="M10 35 L15 17 L32 10 L39 25 L29 39 Z" />
			<path d="M15 17 L29 25 L32 10 M29 25 L39 25 M29 25 L29 39" />
			<path d="M7 12 C12 5 21 4 27 7 M5 18 C10 10 18 8 23 9" />
			<circle cx="34" cy="34" r="2" />
		{:else if space.kind === 'property'}
			<circle cx="24" cy="24" r="12" />
			{#if space.sector === 'ringed-sector'}
				<ellipse cx="24" cy="24" rx="21" ry="6" transform="rotate(-20 24 24)" />
				<path d="M15 18 C20 21 29 21 34 18 M14 29 C21 32 30 31 35 27" />
			{:else if space.sector === 'jovian-system'}
				<path d="M13 19 C20 16 29 22 36 18 M12 25 C20 22 29 29 37 24 M15 31 C22 28 29 34 34 30" />
				<ellipse cx="29" cy="27" rx="3" ry="2" />
			{:else if space.sector === 'home-orbit'}
				<circle cx="19" cy="20" r="3" />
				<circle cx="29" cy="28" r="4" />
				<path d="M8 34 C17 41 34 40 41 31" />
			{:else if space.sector === 'asteroid-belt'}
				<circle cx="18" cy="20" r="2" />
				<circle cx="29" cy="17" r="1.5" />
				<circle cx="31" cy="29" r="2.5" />
				<path d="M8 33 L14 30 M36 12 L40 9" />
			{:else if space.sector === 'ice-giants'}
				<path d="M14 20 L34 20 M13 25 L35 25 M16 30 L32 30" />
				<path d="M9 15 C17 9 31 9 39 15" />
			{:else}
				<circle cx="19" cy="20" r="2.5" />
				<circle cx="29" cy="28" r="3" />
				<path d="M14 31 L19 28 M31 17 L35 20" />
			{/if}
		{/if}
	</g>
</svg>

<style>
	.celestial-icon {
		display: block;
		width: 28px;
		height: 28px;
		flex: 0 0 auto;
	}
</style>
