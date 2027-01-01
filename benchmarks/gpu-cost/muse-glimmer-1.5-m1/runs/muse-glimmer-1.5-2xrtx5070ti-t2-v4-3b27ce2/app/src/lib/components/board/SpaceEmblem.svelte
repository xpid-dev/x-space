<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space }: { space: Space } = $props();
</script>

<svg
	class="h-5 w-5 shrink-0"
	viewBox="0 0 24 24"
	fill="none"
	aria-hidden="true"
	data-testid="emblem-{space.index}"
>
	{#if space.kind === "corner" && space.corner === "earth"}
		<circle cx="12" cy="12" r="6" stroke="var(--corner-earth)" stroke-width="1.6" />
		<ellipse cx="12" cy="12" rx="10" ry="3.4" stroke="var(--corner-earth)" stroke-width="1.2" transform="rotate(-18 12 12)" />
	{:else if space.kind === "corner" && space.corner === "black-hole"}
		<circle cx="12" cy="12" r="4" fill="var(--corner-blackhole)" />
		<ellipse cx="12" cy="12" rx="10" ry="4" stroke="var(--signal-amber)" stroke-width="1.5" transform="rotate(-24 12 12)" />
	{:else if space.kind === "corner"}
		<circle cx="12" cy="12" r="3" stroke="var(--corner-wormhole)" stroke-width="1.6" />
		<circle cx="12" cy="12" r="6.5" stroke="var(--corner-wormhole)" stroke-width="1.2" stroke-dasharray="3 2.4" />
		<circle cx="12" cy="12" r="10" stroke="var(--signal-ion)" stroke-width="1" stroke-dasharray="2 3" />
	{:else if space.kind === "galaxy"}
		<path d="M12 3a9 9 0 1 0 9 9M12 3c-3 3-3 6 0 9s6 3 9 0" stroke="var(--space-galaxy)" stroke-width="1.5" stroke-linecap="round" />
		<circle cx="12" cy="12" r="2.4" fill="var(--space-galaxy)" />
	{:else if space.kind === "card" && space.deck === "anomaly"}
		<path d="M12 3 20 19H4L12 3Z" stroke="var(--space-anomaly)" stroke-width="1.5" stroke-linejoin="round" />
		<circle cx="12" cy="14" r="2.2" fill="var(--space-anomaly)" />
	{:else if space.kind === "card"}
		<path d="M5 16 17 4l3 3L8 19l-3-3Z" stroke="var(--space-subspace)" stroke-width="1.5" stroke-linejoin="round" />
		<path d="M4 20h7" stroke="var(--space-subspace)" stroke-width="1.5" stroke-linecap="round" />
	{:else if space.name === "The Moon"}
		<path d="M15.5 4.5A8.5 8.5 0 1 0 19.5 15.5 6.8 6.8 0 0 1 15.5 4.5Z" fill="var(--sector-home-orbit)" opacity="0.9" />
	{:else if space.name === "Saturn"}
		<circle cx="12" cy="12" r="5" stroke="var(--sector-ringed-sector)" stroke-width="1.5" />
		<ellipse cx="12" cy="12" rx="10" ry="3" stroke="var(--sector-ringed-sector)" stroke-width="1.2" />
	{:else if space.name === "Jupiter"}
		<circle cx="12" cy="12" r="8" stroke="var(--sector-jovian-system)" stroke-width="1.5" />
		<path d="M5 10h14M4.5 14.5h15" stroke="var(--sector-jovian-system)" stroke-width="1.2" />
	{:else}
		<circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.5" />
		<circle cx="9.5" cy="9.5" r="1.4" fill="currentColor" opacity="0.7" />
		<circle cx="14.5" cy="14" r="1" fill="currentColor" opacity="0.5" />
	{/if}
</svg>
