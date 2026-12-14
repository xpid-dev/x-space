<script lang="ts">
	import { Orbit, Rocket, Satellite, Telescope } from "@lucide/svelte";
	import type { ShipIconId } from "$lib/engine/types";

	let {
		icon = "rocket",
		size = 14,
		strokeWidth = 2.2,
		class: className = "",
	}: {
		icon?: ShipIconId;
		size?: number;
		strokeWidth?: number;
		class?: string;
	} = $props();
</script>

{#if icon === "satellite"}
	<Satellite {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "telescope"}
	<Telescope {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === "orbit"}
	<Orbit {size} {strokeWidth} class={className} aria-hidden="true" />
{:else}
	<Rocket {size} {strokeWidth} class={className} aria-hidden="true" />
{/if}
