<script lang="ts">
	import { Orbit, Rocket, Satellite, Sparkles } from '@lucide/svelte';
	import type { ShipIcon } from '$lib/engine/types';

	let {
		icon,
		size = 16,
		strokeWidth = 2,
		class: className = ''
	}: {
		icon: ShipIcon;
		size?: number;
		strokeWidth?: number;
		class?: string;
	} = $props();
</script>

{#if icon === 'rocket'}
	<Rocket {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === 'satellite'}
	<Satellite {size} {strokeWidth} class={className} aria-hidden="true" />
{:else if icon === 'ufo'}
	<Orbit {size} {strokeWidth} class={className} aria-hidden="true" />
{:else}
	<Sparkles {size} {strokeWidth} class={className} aria-hidden="true" />
{/if}
