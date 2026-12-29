<script lang="ts">
	import type { PlayerIcon } from "$lib/engine/types";

	let { icon, class: className = "" }: { icon: PlayerIcon; class?: string } = $props();
</script>

<svg class={className} viewBox="0 0 24 24" aria-hidden="true" data-ship-icon={icon}>
	{#if icon === "rocket"}
		<path d="M12 2 20 20 12 16 4 20Z" />
		<path d="m12 7 0 7" />
	{:else if icon === "satellite"}
		<rect x="8" y="8" width="8" height="8" rx="2" />
		<path d="M3 12h5m8 0h5M12 3v5m0 8v5M5 5l3 3m8 8 3 3M19 5l-3 3M8 16l-3 3" />
	{:else if icon === "orbit"}
		<circle cx="12" cy="12" r="3" />
		<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-35 12 12)" />
		<circle cx="20" cy="7" r="1.5" />
	{:else}
		<path d="m12 2 2.8 6.2L21 9l-4.5 4.2L18 20l-6-3.2L6 20l1.5-6.8L3 9l6.2-.8Z" />
	{/if}
</svg>
