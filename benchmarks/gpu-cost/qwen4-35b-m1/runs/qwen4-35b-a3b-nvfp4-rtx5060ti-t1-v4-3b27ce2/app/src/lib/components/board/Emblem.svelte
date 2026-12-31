<script lang="ts">
	import type { Space } from '$lib/engine/types';
	import { EMBLEMS, emblemKeyFor, type EmblemShape } from './emblems';

	let { space }: { space: Space } = $props();

	const FALLBACK_EMBLEM: EmblemShape = { d: 'M12 3a9 9 0 0 1 9 9 M12 21a9 9 0 0 1-9-9' };
	const shape = $derived(EMBLEMS[emblemKeyFor(space)] ?? FALLBACK_EMBLEM);
</script>

<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
	<path
		d={shape.d}
		fill="none"
		stroke="currentColor"
		stroke-width="1.7"
		stroke-linecap="round"
		stroke-linejoin="round"
	/>
	{#if shape.fill}
		<path d={shape.fill} fill="currentColor" stroke="none" />
	{/if}
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
