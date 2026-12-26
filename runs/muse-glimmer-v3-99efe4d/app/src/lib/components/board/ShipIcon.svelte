<script lang="ts">
	import type { ShipIcon as ShipIconId } from "$lib/engine/setup";
	import { Orbit, Rocket, Satellite, Sparkles, Star, Telescope } from "@lucide/svelte";

	interface Props {
		icon: ShipIconId;
		class?: string;
	}

	let { icon, class: className = "h-3.5 w-3.5" }: Props = $props();
</script>

{#if icon === "rocket"}
	<Rocket class={className} aria-hidden="true" />
{:else if icon === "satellite"}
	<Satellite class={className} aria-hidden="true" />
{:else if icon === "orbiter"}
	<Orbit class={className} aria-hidden="true" />
{:else if icon === "comet"}
	<Sparkles class={className} aria-hidden="true" />
{:else if icon === "probe"}
	<Telescope class={className} aria-hidden="true" />
{:else}
	<Star class={className} aria-hidden="true" />
{/if}
