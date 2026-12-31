<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();
</script>

<svg class="space-icon" viewBox="0 0 32 32" aria-hidden="true">
	{#if space.kind === 'corner' && space.corner === 'earth'}
		<circle cx="16" cy="16" r="8" class="icon-fill" />
		<path d="M8 16 Q16 8 24 16 Q16 24 8 16 M16 7 L16 25 M10 11 L22 21" class="icon-line" />
		<ellipse cx="16" cy="16" rx="14" ry="5" class="icon-orbit" />
	{:else if space.kind === 'corner' && (space.corner === 'wormhole-alpha' || space.corner === 'wormhole-beta')}
		<path d="M25 7 C9 3 4 17 13 24 C22 31 30 18 21 12 C14 7 9 16 15 19" class="icon-line thick" />
		<path d="M7 25 L25 7" class="icon-line" />
		<circle cx="16" cy="16" r="3" class="icon-fill" />
	{:else if space.kind === 'corner' && space.corner === 'black-hole'}
		<ellipse cx="16" cy="16" rx="14" ry="6" class="icon-line thick" transform="rotate(-24 16 16)" />
		<circle cx="16" cy="16" r="7" class="icon-fill dark" />
		<path d="M4 20 Q16 8 28 12" class="icon-line" />
	{:else if space.kind === 'galaxy'}
		<path d="M27 8 C11 1 3 14 11 23 C19 32 31 20 23 13 C17 8 10 14 14 19 C17 23 22 19 19 16" class="icon-line thick" />
		<circle cx="16" cy="16" r="2.5" class="icon-fill" />
	{:else if space.kind === 'card' && space.deck === 'anomaly'}
		<path d="M16 3 L28 25 L4 25 Z" class="icon-line thick" />
		<path d="M16 8 L16 20 M11 22 L21 22 M8 27 L24 27" class="icon-line" />
	{:else if space.kind === 'card'}
		<path d="M7 5 L25 5 L25 27 L7 27 Z M11 10 L21 10 M11 15 L21 15 M11 20 L17 20" class="icon-line" />
		<path d="M4 9 L7 5 M28 23 L25 27" class="icon-line" />
	{:else if space.kind === 'property'}
		<circle cx="16" cy="16" r="9" class="icon-fill" />
		<path d="M10 12 Q16 8 22 12 M9 19 Q16 23 23 19" class="icon-line" />
		{#if space.group === 'ringed-sector'}
			<ellipse cx="16" cy="16" rx="15" ry="4" class="icon-orbit" transform="rotate(-18 16 16)" />
		{:else if space.index === 27}
			<circle cx="12" cy="13" r="2" class="icon-crater" />
			<circle cx="20" cy="19" r="2.5" class="icon-crater" />
		{:else if space.group === 'home-orbit'}
			<path d="M3 16 L29 16 M16 3 L16 29" class="icon-line" />
		{/if}
	{/if}
</svg>

<style>
	.space-icon {
		width: 24px;
		height: 24px;
		flex: none;
		overflow: visible;
	}

	.icon-fill {
		fill: color-mix(in srgb, var(--space-accent) 55%, #111b2f);
		stroke: var(--space-accent);
		stroke-width: 1.2;
	}

	.icon-fill.dark {
		fill: #060a13;
	}

	.icon-line {
		fill: none;
		stroke: var(--space-accent);
		stroke-width: 1.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.icon-line.thick {
		stroke-width: 2;
	}

	.icon-orbit {
		fill: none;
		stroke: var(--space-accent);
		stroke-width: 1.2;
		opacity: 0.8;
	}

	.icon-crater {
		fill: #060a13;
		stroke: var(--space-accent);
		stroke-width: 0.8;
	}
</style>
