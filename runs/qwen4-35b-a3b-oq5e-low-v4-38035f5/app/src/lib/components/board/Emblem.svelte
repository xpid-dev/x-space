<script lang="ts">
	import type { EmblemId } from '$lib/engine/types';

	let { emblem, class: className = '' }: { emblem: EmblemId; class?: string } = $props();
</script>

<!-- Bespoke stroke-consistent celestial iconography (docs/DESIGN-BRIEF.md §4 — no emoji). -->
<svg
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="1.6"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	class={className}
	data-emblem={emblem}
>
	{#if emblem === 'earth'}
		<circle cx="12" cy="12" r="6.2" />
		<path d="M8.4 9.2c1.2 1 2.2 2.6 2.1 4.4M13 6.4c-.4 1.8.2 3.6 1.6 4.8M10.8 17.8c1.6-.6 3-1.8 3.8-3.4" />
		<ellipse cx="12" cy="12" rx="10" ry="3.6" transform="rotate(-18 12 12)" opacity="0.75" />
	{:else if emblem === 'wormhole'}
		<circle cx="8.2" cy="12" r="4.4" />
		<circle cx="15.8" cy="12" r="4.4" />
		<path d="M8.2 7.6c2.4 1.2 5.2 1.2 7.6 0M8.2 16.4c2.4-1.2 5.2-1.2 7.6 0" opacity="0.8" />
		<path d="M10.6 10.2l2.8 3.6M13.4 10.2l-2.8 3.6" opacity="0.9" />
	{:else if emblem === 'blackhole'}
		<circle cx="12" cy="12" r="3.1" fill="currentColor" stroke="none" />
		<ellipse cx="12" cy="12" rx="9.4" ry="3.4" transform="rotate(-14 12 12)" />
		<ellipse cx="12" cy="12" rx="6.4" ry="2.2" transform="rotate(-14 12 12)" opacity="0.7" />
		<path d="M12 2.6v2.2M12 19.2v2.2" opacity="0.6" />
	{:else if emblem === 'moon'}
		<path d="M15.8 3.9a8.6 8.6 0 1 0 4.3 13.4A9.4 9.4 0 0 1 15.8 3.9Z" />
		<circle cx="9.2" cy="13.6" r="1.5" opacity="0.8" />
		<circle cx="12.6" cy="17.4" r="0.9" opacity="0.8" />
	{:else if emblem === 'galaxy'}
		<path d="M12 12c.2-2.4 2.4-4 4.8-3.6M12 12c-.2 2.4-2.4 4-4.8 3.6" />
		<path d="M12 12c2.4-.2 4.4 1.6 4.6 4M12 12c-2.4.2-4.4-1.6-4.6-4" opacity="0.85" />
		<circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
		<ellipse cx="12" cy="12" rx="9" ry="9" opacity="0.35" stroke-dasharray="2.4 3.2" />
	{:else if emblem === 'anomaly'}
		<path d="M12 3.4 20 18H4L12 3.4Z" />
		<path d="M12 8.6v4.2M12 15.4v.2" />
		<path d="M5.4 6.2 7 7.8M18.6 6.2 17 7.8" opacity="0.7" />
	{:else if emblem === 'subspace'}
		<path d="M5 15.5a7.5 7.5 0 0 1 11-6.6l-6 6-5 .6Z" />
		<path d="M9.6 14.4 12.8 19M12.8 19l3.4-1.2" opacity="0.85" />
		<path d="M16.6 4.6c1 .7 1.8 1.6 2.4 2.7M18.8 3a10 10 0 0 1 2.6 3.4" opacity="0.7" />
	{:else if emblem === 'cratered'}
		<circle cx="12" cy="12" r="8" />
		<circle cx="9.4" cy="9.6" r="1.7" />
		<circle cx="14.8" cy="13.4" r="1.2" />
		<circle cx="10.2" cy="15.6" r="0.9" />
	{:else if emblem === 'crescent'}
		<path d="M17.4 15.6A8.2 8.2 0 0 1 8 5.2a8.6 8.6 0 1 0 11.2 11.6 8.2 8.2 0 0 1-1.8-1.2Z" />
		<path d="M15.4 4.2v3M13.9 5.7h3" opacity="0.7" />
	{:else if emblem === 'planet'}
		<circle cx="12" cy="12" r="7.6" />
		<path d="M5.4 9.8c4.2 1.8 9 1.8 13.2 0M5.4 14.2c4.2-1.8 9-1.8 13.2 0" opacity="0.75" />
	{:else if emblem === 'asteroid'}
		<path d="M9 4.8 15.6 6l3.6 5.4-2.4 6-6.6 1.8-4.8-4.6.6-6.8L9 4.8Z" />
		<circle cx="10.6" cy="10.4" r="1.1" opacity="0.8" />
		<circle cx="14.2" cy="14.6" r="0.8" opacity="0.8" />
	{:else if emblem === 'ringed'}
		<circle cx="12" cy="12" r="5.4" />
		<ellipse cx="12" cy="12" rx="10" ry="3" transform="rotate(-16 12 12)" />
		<path d="M9.4 10.2c1.6.8 3.6.8 5.2 0" opacity="0.7" />
	{:else if emblem === 'ice'}
		<path d="M12 3.2 18 12l-6 8.8L6 12l6-8.8Z" />
		<path d="M12 3.2V20.8M6 12h12" opacity="0.6" />
		<path d="M9 7.6 15 16.4M15 7.6 9 16.4" opacity="0.35" />
	{:else if emblem === 'dwarf'}
		<circle cx="9" cy="14.6" r="3.4" />
		<ellipse cx="12" cy="12" rx="9.2" ry="6.4" transform="rotate(-20 12 12)" opacity="0.55" stroke-dasharray="2.2 3" />
		<circle cx="19" cy="7.6" r="1" fill="currentColor" stroke="none" />
	{:else}
		<path d="M5 19V9.6L12 4l7 5.6V19" />
		<path d="M5 19h14" />
		<circle cx="12" cy="12.6" r="3" />
		<path d="M12 9.6v-2M12 17.6v-2" opacity="0.7" />
	{/if}
</svg>
<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
