<script lang="ts">
	import type { CardIcon } from "$lib/engine/types";

	let { icon }: { icon: CardIcon } = $props();
</script>

<svg class="card-glyph" viewBox="0 0 48 48" aria-hidden="true" data-card-icon={icon}>
	{#if icon === "black-hole" || icon === "singularity"}
		<circle cx="24" cy="24" r="15" />
		<circle cx="24" cy="24" r="7" />
		<path d="M4 24h8m24 0h8M24 4v8m0 24v8" />
	{:else if icon === "solar" || icon === "ion" || icon === "wind"}
		<circle cx="24" cy="24" r="8" />
		<path d="M24 3v8m0 26v8M3 24h8m26 0h8M9 9l6 6m18 18 6 6M39 9l-6 6M15 33l-6 6" />
	{:else if icon === "credit"}
		<circle cx="24" cy="24" r="16" />
		<path d="M30 16c-2-2-12-3-12 3 0 7 14 3 14 11 0 7-11 7-15 3m7-20v24" />
	{:else if icon === "escape" || icon === "repair"}
		<path d="M8 38 36 10l4 4-28 28Z M12 30l6 6M28 14l6 6" />
		<path d="m6 42 8-2-6-6Z" />
	{:else if icon === "asteroid" || icon === "debris" || icon === "cargo"}
		<path d="m8 30 5-17 15-7 12 12-5 18-17 4Z" />
		<path d="m13 13 12 9 15-4M25 22l-4 17" />
	{:else if icon === "galaxy" || icon === "array" || icon === "royalty" || icon === "data"}
		<circle cx="24" cy="24" r="5" />
		<ellipse cx="24" cy="24" rx="20" ry="9" transform="rotate(-30 24 24)" />
		<ellipse cx="24" cy="24" rx="20" ry="9" transform="rotate(30 24 24)" />
	{:else}
		<circle cx="24" cy="24" r="14" />
		<path d="M8 24h32M24 8v32M12 12l24 24M36 12 12 36" />
	{/if}
</svg>
