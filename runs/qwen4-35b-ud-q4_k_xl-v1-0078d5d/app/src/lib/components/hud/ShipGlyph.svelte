<script lang="ts">
	import Orbit from '@lucide/svelte/icons/orbit';
	import Radar from '@lucide/svelte/icons/radar';
	import Rocket from '@lucide/svelte/icons/rocket';
	import Satellite from '@lucide/svelte/icons/satellite';
	import type { PlayerIcon } from '$lib/engine/types';

	let { icon, class: className = '' }: { icon: PlayerIcon; class?: string } = $props();
</script>

{#if icon === 'rocket'}
	<Rocket class={className} aria-hidden="true" />
{:else if icon === 'satellite'}
	<Satellite class={className} aria-hidden="true" />
{:else if icon === 'orbit'}
	<Orbit class={className} aria-hidden="true" />
{:else}
	<Radar class={className} aria-hidden="true" />
{/if}