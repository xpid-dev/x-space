<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space }: { space: Space } = $props();
</script>

<svg
	class="space-emblem"
	viewBox="0 0 48 48"
	fill="none"
	aria-hidden="true"
	style:color={space.accent}
>
	{#if space.kind === "corner"}
		{#if space.mechanic === "earth"}
			<circle cx="24" cy="24" r="10" stroke="currentColor" stroke-width="2" />
			<path d="M14 20c5-5 14-5 20 0M13 28c7 5 15 5 22 0" stroke="currentColor" stroke-width="1.5" />
			<ellipse cx="24" cy="24" rx="21" ry="8" stroke="currentColor" stroke-width="1.5" transform="rotate(-24 24 24)" />
		{:else if space.mechanic === "wormhole-alpha" || space.mechanic === "wormhole-beta"}
			<path d="M38 12c-8-7-22-5-27 5-5 11 5 23 16 21 9-2 14-11 10-18-3-6-12-8-17-3-4 4-2 11 3 13" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
			<path d="M10 36 38 12" stroke="currentColor" stroke-width="1" stroke-dasharray="3 4" />
			<circle cx="24" cy="24" r="3" fill="currentColor" />
		{:else}
			<ellipse cx="24" cy="24" rx="20" ry="7" stroke="currentColor" stroke-width="2" transform="rotate(-18 24 24)" />
			<circle cx="24" cy="24" r="8" fill="currentColor" opacity=".18" />
			<circle cx="24" cy="24" r="5" stroke="currentColor" stroke-width="2" />
			<path d="M5 31c11 8 27 8 38-2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
		{/if}
	{:else if space.kind === "property"}
		<circle cx="24" cy="24" r="11" stroke="currentColor" stroke-width="2" />
		{#if space.sector === "ringed-sector" || space.sector === "jovian-system"}
			<ellipse cx="24" cy="24" rx="21" ry="6" stroke="currentColor" stroke-width="2" transform="rotate(-20 24 24)" />
		{:else if space.sector === "home-orbit"}
			<path d="M18 15c8 2 12 8 12 17M14 25c7 0 13 4 17 10" stroke="currentColor" stroke-width="1.5" />
			<circle cx="18" cy="20" r="2" fill="currentColor" opacity=".65" />
		{:else if space.sector === "ice-giants"}
			<path d="M15 20h18M14 27h20M18 34h12" stroke="currentColor" stroke-width="1.5" />
		{:else}
			<circle cx="20" cy="20" r="2.5" fill="currentColor" opacity=".55" />
			<circle cx="29" cy="28" r="3.5" stroke="currentColor" stroke-width="1.2" />
		{/if}
	{:else if space.kind === "galaxy"}
		<path d="M39 13c-9-8-24-5-29 5-5 11 4 22 15 21 9-1 15-9 12-16-3-6-12-8-18-4-5 3-5 10-1 14" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" />
		<path d="M9 37 39 11M12 12l25 25" stroke="currentColor" stroke-width="1" opacity=".65" />
		<circle cx="24" cy="24" r="3" fill="currentColor" />
	{:else if space.deck === "anomaly"}
		<path d="m24 5 4 13 13-5-9 11 11 9-14-3-5 13-4-13-14 3 11-9-9-11 13 5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
		<circle cx="24" cy="24" r="4" fill="currentColor" />
	{:else}
		<path d="M9 34h30M13 34V19l11-9 11 9v15M18 34V23h12v11" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
		<path d="M24 10V4m-5 3 5-3 5 3M17 16l-5-4m19 4 5-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
		<circle cx="24" cy="28" r="2" fill="currentColor" />
	{/if}
</svg>
