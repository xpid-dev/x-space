<script lang="ts">
	import type { EmblemKind } from '$lib/engine/types';

	let { emblem }: { emblem: EmblemKind } = $props();
</script>

<svg class="space-glyph" viewBox="0 0 32 32" aria-hidden="true">
	<g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
		{#if emblem === 'earth'}
			<circle cx="16" cy="16" r="7" />
			<path d="M4 19 C10 11 22 9 28 14 M6 24 C13 17 23 17 27 20" />
			<path d="M12 10 L15 14 L12 18 M21 12 L18 16 L22 20" />
		{:else if emblem === 'moon'}
			<path d="M23 5 A11 11 0 1 0 27 25 A9 9 0 0 1 23 5 Z" />
			<circle cx="12" cy="13" r="2" /><circle cx="16" cy="22" r="1.5" />
		{:else if emblem === 'galaxy'}
			<path d="M16 16 C10 10 4 17 9 22 C16 29 28 21 25 12 C22 4 10 5 7 12" />
			<path d="M16 16 C21 20 26 15 22 11 C16 5 7 11 9 18" opacity=".65" />
			<circle cx="16" cy="16" r="2" fill="currentColor" stroke="none" />
		{:else if emblem === 'anomaly'}
			<path d="M16 3 L28 25 L4 25 Z" /><path d="M16 8 L16 25 M10 20 L22 12" />
			<path d="M3 9 L8 12 M29 8 L24 12" opacity=".7" />
		{:else if emblem === 'transmission'}
			<path d="M7 23 Q16 3 25 23 Q16 17 7 23 Z" /><path d="M16 18 L16 28 M10 28 L22 28" />
			<path d="M5 10 Q16 -1 27 10 M9 13 Q16 6 23 13" opacity=".7" />
		{:else if emblem === 'wormhole'}
			<ellipse cx="16" cy="16" rx="12" ry="7" transform="rotate(-25 16 16)" />
			<ellipse cx="16" cy="16" rx="7" ry="12" transform="rotate(35 16 16)" opacity=".7" />
			<circle cx="16" cy="16" r="3" />
		{:else if emblem === 'black-hole'}
			<circle cx="16" cy="16" r="5" fill="currentColor" stroke="none" />
			<ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-18 16 16)" />
			<path d="M4 12 Q16 5 28 12 M5 23 Q16 29 27 22" opacity=".65" />
		{:else if emblem === 'gateway'}
			<path d="M16 3 L27 9 L27 23 L16 29 L5 23 L5 9 Z" />
			<circle cx="16" cy="16" r="6" /><path d="M16 7 L16 11 M16 21 L16 25 M7 16 L11 16 M21 16 L25 16" />
		{:else}
			<circle cx="16" cy="16" r="8" />
			<ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-20 16 16)" />
			<path d="M11 11 Q16 8 21 11" opacity=".7" />
		{/if}
	</g>
</svg>

<style>
	.space-glyph {
		display: block;
		width: 100%;
		height: 100%;
		flex: none;
	}
</style>
