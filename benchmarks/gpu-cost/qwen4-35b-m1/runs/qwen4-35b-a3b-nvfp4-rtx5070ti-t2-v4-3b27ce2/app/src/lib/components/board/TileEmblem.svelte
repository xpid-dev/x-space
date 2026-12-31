<script lang="ts">
	import type { Space } from "$lib/engine/types";

	/**
	 * Bespoke geometric celestial emblems (docs/DESIGN-BRIEF.md §4):
	 * grant rings for Earth, linked vortices for wormholes, an accretion
	 * disk for the Black Hole, spirals for galaxies, prism/dish for cards.
	 */
	let { space, color }: { space: Space; color: string } = $props();
</script>

<svg viewBox="0 0 20 20" class="size-full" aria-hidden="true" style="--emblem: {color}">
	{#if space.kind === "corner" && space.cornerId === "earth"}
		<circle cx="10" cy="10" r="4.2" fill="var(--emblem)" opacity="0.9" />
		<ellipse cx="10" cy="10" rx="8.4" ry="3.1" fill="none" stroke="var(--emblem)" stroke-width="1.1" transform="rotate(-18 10 10)" />
		<ellipse cx="10" cy="10" rx="8.4" ry="3.1" fill="none" stroke="var(--emblem)" stroke-width="0.7" opacity="0.5" transform="rotate(24 10 10)" />
	{:else if space.kind === "corner" && (space.cornerId === "wormhole-alpha" || space.cornerId === "wormhole-beta")}
		<path d="M10 2.6 A7.4 7.4 0 1 1 3.4 13.4" fill="none" stroke="var(--emblem)" stroke-width="1.3" stroke-linecap="round" />
		<path d="M10 5.6 A4.4 4.4 0 1 0 14.2 12.2" fill="none" stroke="var(--emblem)" stroke-width="1.1" stroke-linecap="round" opacity="0.75" />
		<circle cx="10" cy="10" r="1.5" fill="var(--emblem)" />
	{:else if space.kind === "corner"}
		<!-- Black Hole: accretion disk -->
		<ellipse cx="10" cy="10" rx="8.2" ry="3.4" fill="none" stroke="var(--emblem)" stroke-width="1.2" transform="rotate(-14 10 10)" />
		<circle cx="10" cy="10" r="3.6" fill="#060a13" stroke="var(--emblem)" stroke-width="1.2" />
		<path d="M10 3.2 A6.8 6.8 0 0 1 16.8 10" fill="none" stroke="#ffb84d" stroke-width="1" stroke-linecap="round" opacity="0.8" />
	{:else if space.kind === "galaxy"}
		<path d="M10 10 m0 -1 a1 1 0 1 1 -0.01 0" fill="var(--emblem)" />
		<path d="M10.4 9.6 C13.6 8.4 16.8 10.4 16.2 13.2 C15.6 16 12 17.4 9.4 16.4" fill="none" stroke="var(--emblem)" stroke-width="1.2" stroke-linecap="round" />
		<path d="M9.6 10.4 C6.4 11.6 3.2 9.6 3.8 6.8 C4.4 4 8 2.6 10.6 3.6" fill="none" stroke="var(--emblem)" stroke-width="1.2" stroke-linecap="round" />
		<circle cx="10" cy="10" r="1.3" fill="var(--emblem)" />
	{:else if space.kind === "card" && space.deck === "anomaly"}
		<!-- Cosmic Anomaly: flare prism -->
		<path d="M10 2.8 L17 15.6 L3 15.6 Z" fill="none" stroke="var(--emblem)" stroke-width="1.2" stroke-linejoin="round" />
		<path d="M10 7.4 L10 15.6 M6.6 15.6 L13.4 15.6" stroke="var(--emblem)" stroke-width="0.9" opacity="0.7" />
		<path d="M10 2.8 L10 0.9 M15.8 5 L17.4 3.4 M4.2 5 L2.6 3.4" stroke="var(--emblem)" stroke-width="1" stroke-linecap="round" />
	{:else if space.kind === "card"}
		<!-- Subspace Transmission: signal dish -->
		<path d="M4.6 12.4 A6.4 6.4 0 0 1 15.4 12.4" fill="none" stroke="var(--emblem)" stroke-width="1.3" stroke-linecap="round" />
		<path d="M10 12.4 L10 17.2 M6.8 17.2 L13.2 17.2" stroke="var(--emblem)" stroke-width="1.1" stroke-linecap="round" />
		<circle cx="10" cy="9.6" r="1.4" fill="var(--emblem)" />
		<path d="M13.4 5.4 A4.8 4.8 0 0 1 15.6 8.2 M14.6 3.2 A7.6 7.6 0 0 1 17.8 7.4" fill="none" stroke="var(--emblem)" stroke-width="0.9" stroke-linecap="round" opacity="0.7" />
	{:else}
		<!-- Property: planet with sector bands -->
		<circle cx="10" cy="10" r="5.6" fill="var(--emblem)" opacity="0.85" />
		<path d="M4.9 8.4 Q10 10.4 15.1 8.4 M4.9 11.8 Q10 13.6 15.1 11.8" fill="none" stroke="#060a13" stroke-width="1" opacity="0.55" />
		<circle cx="10" cy="10" r="5.6" fill="none" stroke="rgba(233,238,251,0.4)" stroke-width="0.8" />
		{#if space.name === "Saturn" || space.name === "The Moon"}
			<ellipse cx="10" cy="10" rx="8.6" ry="2.6" fill="none" stroke="var(--emblem)" stroke-width="1" transform="rotate(-16 10 10)" opacity="0.9" />
		{/if}
	{/if}
</svg>