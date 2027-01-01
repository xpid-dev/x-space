<script lang="ts">
	import type { Space } from "$lib/engine/types";

	let { space }: { space: Space } = $props();
</script>

{#if space.kind === "corner" && space.corner === "earth"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="5" /><ellipse cx="12" cy="12" rx="10" ry="3.4" transform="rotate(-18 12 12)" /><circle cx="9.5" cy="10" r="1" fill="currentColor" stroke="none" /></svg>
{:else if space.kind === "corner" && space.corner === "blackhole"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none" /><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-24 12 12)" /><ellipse cx="12" cy="12" rx="7" ry="2.6" transform="rotate(-24 12 12)" opacity=".6" /></svg>
{:else if space.kind === "corner"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9" /><path d="M12 3v6M12 3l3 3M3 12h6M3 12l3-3" /><circle cx="12" cy="12" r="2.4" /></svg>
{:else if space.kind === "galaxy"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 12c1.5-1.5 1.5-3.5 0-5-2.5-2.5-6-2-8 .5C1.5 10 2.5 14 6 16c4.5 2.5 10 .5 12-4 1.5-3.5-.5-8-4.5-9.5C8 1 3 3.5 3 9" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /></svg>
{:else if space.kind === "card" && space.deck === "anomaly"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 3l3 6-3 12-3-12 3-6Z" /><path d="M9 9h6M8 13h8" /><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" /></svg>
{:else if space.kind === "card"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 15a10 10 0 0 0 16 0" /><path d="M12 15V6M8 6h8" /><circle cx="12" cy="15" r="1.6" fill="currentColor" stroke="none" /></svg>
{:else if space.name === "Saturn" || space.name === "Jupiter"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="5.2" /><ellipse cx="12" cy="12" rx="10" ry="3.2" transform="rotate(-14 12 12)" /></svg>
{:else if space.name === "The Moon"}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20 14A8.5 8.5 0 1 1 10 4a7 7 0 0 0 10 10Z" /><circle cx="9" cy="11" r="1" fill="currentColor" stroke="none" /><circle cx="13" cy="15" r=".8" fill="currentColor" stroke="none" /></svg>
{:else}
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="6.5" /><path d="M7 9.5c2.5 1 7.5 1 10 0M7.5 14.5c2.5-1 6.5-1 9 0" opacity=".7" /></svg>
{/if}
