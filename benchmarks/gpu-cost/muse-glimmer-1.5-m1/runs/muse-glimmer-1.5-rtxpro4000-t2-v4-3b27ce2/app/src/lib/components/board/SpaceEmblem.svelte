<script lang="ts">
	import type { Space } from "$lib/engine/types.js";

	let { space }: { space: Space } = $props();

	function key(s: Space): string {
		if (s.kind === "corner") return s.corner;
		if (s.kind === "galaxy") return "galaxy";
		if (s.kind === "card") return s.deck;
		return "planet";
	}
</script>

<svg class="h-full w-full" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
	{#if key(space) === "earth"}
		<circle cx="16" cy="16" r="9" fill="none" stroke="currentColor" stroke-width="1.6" />
		<ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="currentColor" stroke-width="1.2" transform="rotate(-18 16 16)" />
		<circle cx="16" cy="16" r="3" fill="currentColor" />
	{:else if key(space) === "wormhole-alpha" || key(space) === "wormhole-beta"}
		<circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-dasharray="4 3" />
		<circle cx="16" cy="16" r="5" fill="none" stroke="currentColor" stroke-width="1.4" />
		<path d="M16 6 L19 16 L16 26 L13 16 Z" fill="currentColor" opacity="0.85" />
	{:else if key(space) === "black-hole"}
		<circle cx="16" cy="16" r="6" fill="currentColor" />
		<ellipse cx="16" cy="16" rx="14" ry="4.5" fill="none" stroke="currentColor" stroke-width="1.5" transform="rotate(-22 16 16)" />
	{:else if key(space) === "galaxy"}
		<path d="M16 5 C22 11 22 21 16 27 C10 21 10 11 16 5 Z" fill="none" stroke="currentColor" stroke-width="1.6" />
		<circle cx="16" cy="16" r="3" fill="currentColor" />
		<path d="M8 12 Q16 9 24 12 M8 20 Q16 23 24 20" fill="none" stroke="currentColor" stroke-width="1" opacity="0.7" />
	{:else if key(space) === "anomaly"}
		<path d="M16 5 L27 25 L5 25 Z" fill="none" stroke="currentColor" stroke-width="1.6" />
		<path d="M16 13 L21 23 L11 23 Z" fill="currentColor" opacity="0.8" />
		<circle cx="16" cy="10" r="1.6" fill="currentColor" />
	{:else if key(space) === "subspace"}
		<path d="M16 7 L18.5 17 L16 27 L13.5 17 Z" fill="none" stroke="currentColor" stroke-width="1.5" />
		<path d="M8 12 Q16 6 24 12 M6 17 Q16 10 26 17" fill="none" stroke="currentColor" stroke-width="1.2" />
		<circle cx="16" cy="16" r="2" fill="currentColor" />
	{:else}
		<circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1.6" />
		{#if space.kind === "property" && (space.name === "Saturn" || space.name === "Uranus")}
			<ellipse cx="16" cy="16" rx="14" ry="4" fill="none" stroke="currentColor" stroke-width="1.2" transform="rotate(-16 16 16)" />
		{/if}
		<circle cx="12.5" cy="13" r="2" fill="currentColor" opacity="0.75" />
		<circle cx="19.5" cy="18.5" r="1.4" fill="currentColor" opacity="0.55" />
	{/if}
</svg>
