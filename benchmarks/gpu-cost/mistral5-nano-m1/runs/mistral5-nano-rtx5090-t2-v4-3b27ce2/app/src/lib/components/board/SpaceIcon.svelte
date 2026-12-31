<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg
	class="space-icon"
	viewBox="0 0 32 32"
	style={`color: ${space.colorToken}`}
	aria-hidden="true"
>
	<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
		{#if space.visual === 'rock'}
			<circle cx="16" cy="16" r="10" fill="currentColor" fill-opacity=".13" />
			<circle cx="12" cy="12" r="2.2" /><circle cx="20" cy="18" r="3" />
			<path d="M8 21c4 3 11 4 16 0M11 7l2 2" opacity=".7" />
		{:else if space.visual === 'gas-giant'}
			<circle cx="16" cy="16" r="9" fill="currentColor" fill-opacity=".16" />
			<ellipse cx="16" cy="16" rx="15" ry="5" transform="rotate(-18 16 16)" />
			<path d="M9 12h14M8 17h16M11 22h10" opacity=".65" />
		{:else if space.visual === 'moon'}
			<path d="M21 5a11 11 0 1 0 5 18A12 12 0 0 1 21 5Z" fill="currentColor" fill-opacity=".16" />
			<circle cx="12" cy="13" r="2" /><circle cx="17" cy="21" r="2.5" />
			<path d="M6 25c5 2 12 2 17-1" opacity=".65" />
		{:else if space.visual === 'galaxy'}
			<path d="M16 16c-1-5 5-7 8-3s0 10-6 10-12-5-10-12S19 1 25 5" />
			<path d="M16 16c1 3-3 5-5 2s0-6 4-6 7 4 5 8" opacity=".7" />
			<circle cx="16" cy="16" r="1.5" fill="currentColor" />
		{:else if space.visual === 'anomaly'}
			<path d="m16 3 4 9 9 4-9 4-4 9-4-9-9-4 9-4Z" fill="currentColor" fill-opacity=".16" />
			<path d="M16 8v16M8 16h16M4 5l5 5m19-5-5 5M4 27l5-5m19 5-5-5" opacity=".7" />
		{:else if space.visual === 'transmission'}
			<path d="M7 20c0-9 18-9 18 0-4 5-14 5-18 0Z" fill="currentColor" fill-opacity=".14" />
			<path d="M16 15v12m-5 0h10M11 8C7 12 7 18 10 22m11-14c4 4 4 10 1 14" />
			<circle cx="16" cy="20" r="2" fill="currentColor" />
		{:else if space.visual === 'earth'}
			<circle cx="16" cy="16" r="10" fill="currentColor" fill-opacity=".16" />
			<path d="m10 9 4 2 1 4-3 3 1 5-4-2-2-6Zm12 2 4 3-1 5-4 1-2-4Z" fill="currentColor" fill-opacity=".35" />
			<ellipse cx="16" cy="16" rx="15" ry="5" transform="rotate(18 16 16)" />
		{:else if space.visual === 'wormhole'}
			<ellipse cx="11" cy="16" rx="7" ry="11" transform="rotate(25 11 16)" />
			<ellipse cx="21" cy="16" rx="7" ry="11" transform="rotate(-25 21 16)" />
			<path d="M11 5c8 5 8 17 0 22m10-22c-8 5-8 17 0 22" opacity=".7" />
		{:else if space.visual === 'black-hole'}
			<ellipse cx="16" cy="16" rx="15" ry="6" transform="rotate(-20 16 16)" />
			<ellipse cx="16" cy="16" rx="10" ry="4" transform="rotate(25 16 16)" opacity=".75" />
			<circle cx="16" cy="16" r="5" fill="currentColor" fill-opacity=".35" />
			<path d="M3 9c7-5 18-5 25 1M5 25c8 4 17 3 23-2" opacity=".6" />
		{:else}
			<path d="m16 3 11 6v14l-11 6-11-6V9Z" fill="currentColor" fill-opacity=".12" />
			<path d="M11 25V12l5-3 5 3v13M8 27h16M16 9v16" />
			<path d="m5 7 3 2m19-2-3 2" opacity=".7" />
		{/if}
	</g>
</svg>

<style>
	.space-icon {
		display: block;
		width: 18px;
		height: 18px;
		flex: none;
	}
</style>
